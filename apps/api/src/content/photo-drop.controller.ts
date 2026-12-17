import { Body, Controller, Get, HttpCode, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { FeaturePolicyGuard } from '../feature-policy/feature-policy.guard';
import { RequiresFeature } from '../feature-policy/requires-feature.decorator';
import { RateLimit } from '../common/security/rate-limit.guard';
import { PhotoDropService } from './photo-drop.service';

/** rt482 — the salon's counter QR: its link, on/off, replace. Owner or Lumio staff in a support session. */
@Roles(UserRole.SALON_ADMIN, UserRole.SUPER_ADMIN)
@UseGuards(FeaturePolicyGuard)
@RequiresFeature('aiOffice')
@Controller('photo-drop')
export class PhotoDropController {
  constructor(private readonly svc: PhotoDropService) {}

  @Get()
  view(@CurrentUser() user: AuthenticatedUser) { return this.svc.view(user); }

  @Patch()
  update(@CurrentUser() user: AuthenticatedUser, @Body() body: { enabled?: unknown; rotate?: unknown }) { return this.svc.update(user, body ?? {}); }
}

/** The phone at the counter: no account, the code on the QR is the credential and resolves to one salon. */
@Public()
@Controller('public/photo-drop')
export class PhotoDropPublicController {
  constructor(private readonly svc: PhotoDropService) {}

  @Get(':code/info')
  @RateLimit(60, 60_000)
  info(@Param('code') code: string) { return this.svc.info(String(code ?? '')); }

  @Post(':code/photo')
  @HttpCode(200)
  @RateLimit(20, 10 * 60_000)
  photo(@Param('code') code: string, @Body() body: { dataUrl?: unknown }) { return this.svc.receive(String(code ?? ''), body?.dataUrl); }
}
