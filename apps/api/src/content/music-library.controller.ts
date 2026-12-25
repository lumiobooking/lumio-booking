import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { SUPPORT_ROLE } from '../support/support.service';
import { MusicLibraryService } from './music-library.service';

/**
 * rt655 — Lumio's music library. Keeping it (list, add, switch off, remove) is the Lumio team's only: support
 * accounts and Super Admin — a shop's own login never reaches these. It is platform data and takes no tenant id.
 */
@Controller('support/music')
export class MusicLibraryController {
  constructor(private readonly svc: MusicLibraryService) {}

  @Roles(SUPPORT_ROLE, UserRole.SUPER_ADMIN)
  @Get()
  view() { return this.svc.view(); }

  @Roles(SUPPORT_ROLE, UserRole.SUPER_ADMIN)
  @Post()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 25_000_000 } }))
  add(@CurrentUser() user: AuthenticatedUser, @UploadedFile() file: { buffer: Buffer; mimetype?: string; originalname?: string } | undefined, @Body() body: Record<string, unknown>) {
    return this.svc.add(user, file, body ?? {});
  }

  @Roles(SUPPORT_ROLE, UserRole.SUPER_ADMIN)
  @Patch(':id')
  update(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: { on?: unknown }) { return this.svc.update(user, id, body ?? {}); }

  @Roles(SUPPORT_ROLE, UserRole.SUPER_ADMIN)
  @Delete(':id')
  @HttpCode(200)
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.svc.remove(user, id); }
}

/**
 * A track's bytes for whichever page is drawing a video: the render station (the Lumio team) or a shop's own
 * designer page. Read-only, and only a track in the library; nothing of any shop is in it.
 */
@Controller('music')
export class MusicBytesController {
  constructor(private readonly svc: MusicLibraryService) {}

  @Roles(SUPPORT_ROLE, UserRole.SUPER_ADMIN, UserRole.SALON_ADMIN, UserRole.STAFF)
  @Get(':id/bytes')
  async bytes(@Param('id') id: string, @Res() res: Response) {
    const { stream, type, length } = await this.svc.bytes(id);
    res.setHeader('Content-Type', type);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    if (length) res.setHeader('Content-Length', String(length));
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  }
}
