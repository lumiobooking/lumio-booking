import { Body, Controller, Get, HttpCode, Patch, Post, Query, Res, UseGuards } from '@nestjs/common';
import { Response } from 'express';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { OAuthGate, tenantOfState } from '../common/oauth-gate.service';
import { FeaturePolicyGuard } from '../feature-policy/feature-policy.guard';
import { RequiresFeature } from '../feature-policy/requires-feature.decorator';
import { IgDirectService } from './ig-direct.service';

/** rt500 — the salon's side: see, start, end the Instagram Login connection. Same doors as TikTok. */
@Roles(UserRole.SALON_ADMIN)
@Controller('instagram-direct')
export class IgDirectController {
  constructor(private readonly svc: IgDirectService, private readonly gate: OAuthGate) {}

  @UseGuards(FeaturePolicyGuard)
  @RequiresFeature('channels')
  @Post('oauth/confirm')
  @HttpCode(200)
  async oauthConfirm(@CurrentUser() user: AuthenticatedUser, @Body() dto: { n?: string; c?: string }) {
    const q = await this.gate.claim(user, 'instagram', String(dto?.n ?? ''), String(dto?.c ?? ''));
    return { redirect: await this.svc.callback(q.code || '', q.state || '', undefined) };
  }

  @Get()
  status(@CurrentUser() user: AuthenticatedUser) { return this.svc.status(user); }

  @UseGuards(FeaturePolicyGuard)
  @RequiresFeature('channels')
  @Get('connect')
  connect(@CurrentUser() user: AuthenticatedUser) { return this.svc.authUrl(user); }

  @UseGuards(FeaturePolicyGuard)
  @RequiresFeature('channels')
  @Post('disconnect')
  @HttpCode(200)
  disconnect(@CurrentUser() user: AuthenticatedUser) { return this.svc.disconnect(user); }
}

/** Public callback: no logged-in user, only the signed state; applied from the salon's own session (oauth-gate). */
@Controller('instagram-direct')
export class IgDirectOAuthController {
  constructor(private readonly svc: IgDirectService, private readonly gate: OAuthGate) {}

  @Public()
  @Get('callback')
  async callback(@Query('code') code: string, @Query('state') state: string, @Query('error') error: string, @Res() res: Response) {
    const parked = error ? null : await this.gate.park('instagram', tenantOfState(this.svc, state ?? ''), { code: code ?? '', state: state ?? '' });
    res.redirect(parked ?? await this.svc.callback(code ?? '', state ?? '', error || undefined));
  }
}

/** Super Admin: the Instagram app's ID and secret, typed in the app, shown back masked. */
@Roles(UserRole.SUPER_ADMIN)
@Controller('admin/instagram-app')
export class IgAppKeysController {
  constructor(private readonly svc: IgDirectService) {}
  @Get()
  status() { return this.svc.keysStatus(); }
  @Patch()
  save(@CurrentUser() user: AuthenticatedUser, @Body() body: { appId?: unknown; appSecret?: unknown }) { return this.svc.saveKeys(user, body ?? {}); }
}
