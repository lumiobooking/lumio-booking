import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { FeaturePolicyGuard } from '../feature-policy/feature-policy.guard';
import { RequiresFeature } from '../feature-policy/requires-feature.decorator';
import { AutopilotService } from './autopilot.service';
import { BookButtonsService } from './book-buttons.service';

/**
 * rt357: the content autopilot. Part of the AI office, so behind the same
 * 'aiOffice' switch (platform-managed until launch). Tenant from the token
 * only — no route takes a tenant id.
 */
@Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
@UseGuards(FeaturePolicyGuard)
@RequiresFeature('aiOffice')
@Controller('autopilot')
export class AutopilotController {
  constructor(private readonly svc: AutopilotService, private readonly buttons: BookButtonsService) {}

  /** rt407: do the Page button and the Instagram profile link lead to the booking page? Read-only. */
  @Get('book-buttons')
  bookButtons(@CurrentUser() user: AuthenticatedUser) { return this.buttons.check(user); }

  /** rt407: which booking link may go out for this salon — its Lumio page, its own link, or none. */
  @Patch('booking-link')
  bookingLink(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) { return this.buttons.setLink(user, body); }

  @Get()
  view(@CurrentUser() user: AuthenticatedUser) { return this.svc.view(user); }

  @Patch('settings')
  settings(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) { return this.svc.saveSettings(user, body); }

  @Post('assets')
  add(@CurrentUser() user: AuthenticatedUser, @Body() body: { items?: unknown; folder?: unknown; before?: unknown }) { return this.svc.addAssets(user, body ?? {}); }

  @Patch('assets/:id')
  update(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    return this.svc.updateAsset(user, id, body ?? {});
  }

  @Delete('assets/:id')
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.svc.removeAsset(user, id); }

  @Post('import')
  @HttpCode(200)
  importNow(@CurrentUser() user: AuthenticatedUser) { return this.svc.importNow(user); }

  @Post('plan')
  @HttpCode(200)
  plan(@CurrentUser() user: AuthenticatedUser) { return this.svc.planNow(user); }

  @Post('weeks/:monday/approve')
  @HttpCode(200)
  approve(@CurrentUser() user: AuthenticatedUser, @Param('monday') monday: string) { return this.svc.approveWeek(user, monday); }

  // rt361: the designed version, drawn in the browser.
  @Get('design/todo')
  designTodo(@CurrentUser() user: AuthenticatedUser, @Query('id') id?: string) { return this.svc.designTodo(user, id); }

  @Get('assets/:id/bytes')
  async bytes(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Res() res: Response) {
    const { stream, type, length } = await this.svc.assetBytes(user, id);
    res.setHeader('Content-Type', type);
    res.setHeader('Cache-Control', 'private, max-age=600');
    if (length) res.setHeader('Content-Length', String(length));
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  }

  /** rt767: a few moments of one of the salon's own files, looked at so the design is framed on the product */
  @Post('assets/:id/look')
  @HttpCode(200)
  look(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: unknown) { return this.svc.lookAt(user, id, body); }

  @Post('design/:id')
  @HttpCode(200)
  designDone(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: { url?: unknown; skip?: unknown; opt?: unknown; slide?: unknown; size?: unknown }) {
    return this.svc.designDone(user, id, body ?? {});
  }

  @Post('posts/:id/now')
  @HttpCode(200)
  now(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.svc.postNow(user, id); }

  @Post('posts/:id/drop')
  @HttpCode(200)
  drop(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.svc.dropPost(user, id); }
}
