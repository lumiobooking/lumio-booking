import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { UsageGateService } from './usage-gate.service';

/** rt264 — usage beyond the plan runs only on paid credit. */
@Controller('billing')
export class UsageGateController {
  constructor(private readonly gate: UsageGateService) {}

  /** The salon's own: credit, what is paused and why, unpaid usage bills (owner only, own salon). */
  @Roles(UserRole.SALON_ADMIN)
  @Get('usage-gate')
  mine(@CurrentUser() user: AuthenticatedUser) {
    return this.gate.mine(user);
  }

  /** The salon's automatic top-up from its saved card / PayPal. */
  @Roles(UserRole.SALON_ADMIN)
  @Post('usage-gate/auto')
  auto(@CurrentUser() user: AuthenticatedUser, @Body() dto: { enabled?: unknown; amountCents?: unknown }) {
    return this.gate.setAutoTopUp(user, dto ?? {});
  }

  /** Super Admin: every salon's gate this month. */
  @Roles(UserRole.SUPER_ADMIN)
  @Get('admin/usage-gate')
  all() {
    return this.gate.all();
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Get('admin/usage-gate/:tenantId')
  one(@Param('tenantId') tenantId: string) {
    return this.gate.view(tenantId);
  }

  /** Super Admin: { tenantId, mode: 'open' | 'prepaid', note (required to open), until?: 'YYYY-MM' | 'none' }. */
  @Roles(UserRole.SUPER_ADMIN)
  @Post('admin/usage-gate')
  setMode(@CurrentUser() user: AuthenticatedUser, @Body() dto: { tenantId?: string; mode?: unknown; until?: unknown; note?: unknown }) {
    return this.gate.setMode(user.userId ?? null, String(dto?.tenantId ?? ''), dto ?? {});
  }
}
