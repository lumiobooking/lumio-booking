import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { Caps } from '../auth/decorators/caps.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { SUPPORT_ROLE } from '../support/support.service';
import { DesignTemplatesService } from './design-templates.service';

/**
 * rt590 — Kho mẫu thiết kế. The salon's own shelf and its picks, tenant from
 * the token; Lumio's library is written only by Lumio staff (checked in the service).
 */
@Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
@Caps('marketing')
@Controller('content/design-templates')
export class DesignTemplatesController {
  constructor(private readonly svc: DesignTemplatesService) {}

  @Get()
  view(@CurrentUser() user: AuthenticatedUser) { return this.svc.view(user); }

  @Post('pick')
  @HttpCode(200)
  pick(@CurrentUser() user: AuthenticatedUser, @Body() body: { id?: string; on?: boolean }) { return this.svc.pick(user, body?.id, body?.on); }

  @Post()
  @HttpCode(200)
  save(@CurrentUser() user: AuthenticatedUser, @Body() body: Record<string, unknown>) { return this.svc.save(user, body ?? {}); }

  @Delete(':id')
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Query('library') library?: string) {
    return this.svc.remove(user, id, library === '1');
  }

  /** The template picture from our own origin (canvas-safe), for the editor and the salon's own designer page. */
  @Get('image')
  async image(@CurrentUser() user: AuthenticatedUser, @Query('url') url: string, @Res() res: Response) {
    const { stream, type, length } = await this.svc.imageBytes(user.tenantId ?? null, url);
    res.setHeader('Content-Type', type);
    res.setHeader('Cache-Control', 'private, max-age=600');
    if (length) res.setHeader('Content-Length', String(length));
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  }
}

/** The render station's copy of the picture (Lumio staff, any salon's post). */
@Roles(SUPPORT_ROLE, UserRole.SUPER_ADMIN)
@Controller('support/design-templates')
export class DesignTemplatesStationController {
  constructor(private readonly svc: DesignTemplatesService) {}

  @Get('image')
  async image(@Query('url') url: string, @Query('tenant') tenant: string, @Res() res: Response) {
    const { stream, type, length } = await this.svc.imageBytes(tenant || null, url);
    res.setHeader('Content-Type', type);
    res.setHeader('Cache-Control', 'private, max-age=600');
    if (length) res.setHeader('Content-Length', String(length));
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  }
}
