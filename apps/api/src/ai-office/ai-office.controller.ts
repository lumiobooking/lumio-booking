import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { FeaturePolicyGuard } from '../feature-policy/feature-policy.guard';
import { RequiresFeature } from '../feature-policy/requires-feature.decorator';
import { AiOfficeService } from './ai-office.service';

/**
 * The AI office (rt329, unannounced). Every route sits behind the 'aiOffice'
 * switch, which ships platform-managed: a salon gets 403 until Super Admin
 * opens it for them (the pilot) or it is launched. Lumio support sessions and
 * Super Admin pass, so the team can build and check it inside a real salon.
 * Tenant from the token only — no route takes a tenant id.
 */
@Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
@UseGuards(FeaturePolicyGuard)
@RequiresFeature('aiOffice')
@Controller('ai-office')
export class AiOfficeController {
  constructor(private readonly svc: AiOfficeService) {}

  @Get('agents')
  agents(@CurrentUser() user: AuthenticatedUser) { return this.svc.agents(user); }

  @Get('agents/:key/profile')
  profile(@CurrentUser() user: AuthenticatedUser, @Param('key') key: string) { return this.svc.profile(user, key); }

  @Patch('agents/:key')
  setAgent(@CurrentUser() user: AuthenticatedUser, @Param('key') key: string, @Body() body: { autonomy?: unknown; on?: unknown }) {
    return this.svc.setAgent(user, key, body ?? {});
  }

  @Get('approvals')
  approvals(@CurrentUser() user: AuthenticatedUser) { return this.svc.approvals(user); }

  @Post('approvals/decide')
  @HttpCode(200)
  decide(@CurrentUser() user: AuthenticatedUser, @Body() body: { ref?: string; decision?: string }) {
    return this.svc.decide(user, String(body?.ref ?? ''), String(body?.decision ?? ''));
  }

  @Post('assign')
  assign(@CurrentUser() user: AuthenticatedUser, @Body() body: { agent?: unknown; text?: unknown }) {
    return this.svc.assign(user, body ?? {});
  }

  /** rt353: a job said out loud → the words (and the assistant named), for the job box. */
  @Post('voice')
  @HttpCode(200)
  voice(@CurrentUser() user: AuthenticatedUser, @Body() body: { audio?: unknown; mime?: unknown; lang?: unknown }) {
    return this.svc.voiceCommand(user, body ?? {});
  }

  @Get('brief')
  brief(@CurrentUser() user: AuthenticatedUser) { return this.svc.brief(user); }

  @Post('proposals')
  propose(@CurrentUser() user: AuthenticatedUser, @Body() body: Record<string, unknown>) {
    return this.svc.propose(user, body ?? {});
  }

  @Get('marketing')
  marketing(@CurrentUser() user: AuthenticatedUser) { return this.svc.marketing(user); }

  @Get('sources')
  sources(@CurrentUser() user: AuthenticatedUser, @Query('days') days?: string) { return this.svc.sources(user, Number(days) || 30); }

  @Get('segments')
  segments(@CurrentUser() user: AuthenticatedUser) { return this.svc.segments(user); }

  @Get('strip')
  strip(@CurrentUser() user: AuthenticatedUser, @Query('page') page?: string) { return this.svc.strip(user, String(page ?? '')); }

  @Get('ads')
  ads(@CurrentUser() user: AuthenticatedUser) { return this.svc.ads(user); }

  @Get('client-photos')
  clientPhotos(@CurrentUser() user: AuthenticatedUser) { return this.svc.clientPhotos(user); }

  @Post('client-photos/use')
  @HttpCode(200)
  useClientPhoto(@CurrentUser() user: AuthenticatedUser, @Body() body: { feedbackId?: unknown; consent?: unknown }) {
    return this.svc.useClientPhoto(user, body ?? {});
  }

  @Get('activity')
  activity(@CurrentUser() user: AuthenticatedUser, @Query('limit') limit?: string) { return this.svc.activity(user, Number(limit) || 50); }
}
