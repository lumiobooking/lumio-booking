import { Body, Controller, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { VisibilityService } from './visibility.service';

/**
 * rt449 — Super Admin only: the platform keys the growth report measures with
 * (DataForSEO login + API password, Google Maps browser key). Typed in the app,
 * kept in platform_config, shown back masked; the env vars stay the fallback.
 */
@Roles(UserRole.SUPER_ADMIN)
@Controller('admin/visibility-keys')
export class VisibilityKeysController {
  constructor(private readonly vis: VisibilityService) {}

  @Get()
  status() { return this.vis.keysStatus(); }

  @Patch()
  save(@CurrentUser() user: AuthenticatedUser, @Body() body: { dataforseoLogin?: unknown; dataforseoPassword?: unknown; mapsKey?: unknown }) {
    return this.vis.saveKeys(user.userId ?? null, body ?? {});
  }

  @Post('test')
  @HttpCode(200)
  test() { return this.vis.testKeys(); }
}
