import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { RateLimit } from '../common/security/rate-limit.guard';
import { DesignsService } from './designs.service';

/** rt469 — the client's side: their appointment's self-service token is the key. */
@Public()
@Controller('public/design')
export class PublicDesignsController {
  constructor(private readonly designs: DesignsService) {}

  /** rt472 — the salon's design menu, for the booking page before anyone books. */
  @RateLimit(120, 60_000)
  @Get('salon/:slug')
  menu(@Param('slug') slug: string) {
    return this.designs.publicMenu(slug);
  }

  @RateLimit(60, 60_000)
  @Get(':token')
  get(@Param('token') token: string) {
    return this.designs.publicGet(token);
  }

  @RateLimit(20, 15 * 60_000)
  @Post(':token/photo')
  @HttpCode(200)
  photo(@Param('token') token: string, @Body() body: { dataUrl?: string }) {
    return this.designs.publicPhoto(token, String(body?.dataUrl ?? ''));
  }

  @RateLimit(20, 15 * 60_000)
  @Post(':token')
  @HttpCode(200)
  save(@Param('token') token: string, @Body() body: unknown) {
    return this.designs.publicSave(token, body);
  }
}

/** rt469 — the salon's side. A technician sees her own appointments only (service). */
@Controller('appointment-designs')
export class DesignsController {
  constructor(private readonly designs: DesignsService) {}

  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Get('settings')
  settings(@CurrentUser() user: AuthenticatedUser) {
    return this.designs.getSettings(user);
  }

  @Roles(UserRole.SALON_ADMIN)
  @Patch('settings')
  saveSettings(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    return this.designs.saveSettings(user, body);
  }

  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Get()
  list(@CurrentUser() user: AuthenticatedUser, @Query('from') from?: string, @Query('to') to?: string) {
    return this.designs.list(user, from, to);
  }

  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Get(':appointmentId')
  get(@CurrentUser() user: AuthenticatedUser, @Param('appointmentId') id: string) {
    return this.designs.get(user, id);
  }

  /** rt517 — the technician or the desk picks the design's level: { level: key | null, notify?: boolean }. */
  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Post(':appointmentId/level')
  @HttpCode(200)
  level(@CurrentUser() user: AuthenticatedUser, @Param('appointmentId') id: string, @Body() body: unknown) {
    return this.designs.setLevel(user, id, body);
  }

  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Post(':appointmentId/seen')
  @HttpCode(200)
  seen(@CurrentUser() user: AuthenticatedUser, @Param('appointmentId') id: string) {
    return this.designs.markSeen(user, id);
  }
}
