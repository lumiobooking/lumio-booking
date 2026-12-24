import { BadRequestException, Body, Controller, Get, HttpCode, Param, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { SUPPORT_ROLE } from '../support/support.service';
import { AutopilotService } from './autopilot.service';

/**
 * rt360: Lumio's spot check of autopilot posts — step 6 of the autopilot.
 * Platform staff only (Lumio support accounts and Super Admin): a salon's own
 * login never reaches this, and the queue carries no customer data, only the
 * posts themselves and the salon's name.
 */
@Controller('support')
export class AutopilotQaController {
  constructor(private readonly svc: AutopilotService) {}

  @Roles(SUPPORT_ROLE, UserRole.SUPER_ADMIN)
  @Get('autopilot-qa')
  queue(@Query('limit') limit?: string) { return this.svc.qaQueue(Number(limit) || 60); }

  @Roles(SUPPORT_ROLE, UserRole.SUPER_ADMIN)
  @Post('autopilot-qa/:id')
  @HttpCode(200)
  decide(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: { ok?: unknown; note?: unknown }) {
    return this.svc.qaDecide(user, id, body ?? {});
  }

  // ------------------------------------------------------------ rt362: the render station

  @Roles(SUPPORT_ROLE, UserRole.SUPER_ADMIN)
  @Get('autopilot-render/todo')
  renderTodo() { return this.svc.stationTodo(); }

  @Roles(SUPPORT_ROLE, UserRole.SUPER_ADMIN)
  @Get('autopilot-render/assets/:id/bytes')
  async renderBytes(@Param('id') id: string, @Res() res: Response) {
    const { stream, type, length } = await this.svc.stationBytes(id);
    res.setHeader('Content-Type', type);
    res.setHeader('Cache-Control', 'private, no-store');
    if (length) res.setHeader('Content-Length', String(length));
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  }

  @Roles(SUPPORT_ROLE, UserRole.SUPER_ADMIN)
  @Post('autopilot-render/:id')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 130_000_000 } }))
  renderDone(
    @CurrentUser() user: AuthenticatedUser, @Param('id') id: string,
    @UploadedFile() file: { buffer: Buffer; mimetype?: string; originalname?: string } | undefined,
    @Body() body: { skip?: string | boolean; opt?: string; slide?: string; size?: string },
  ) {
    const skip = body?.skip === true || body?.skip === 'true';
    if (!skip && !file) throw new BadRequestException('Thiếu file đã thiết kế.');
    return this.svc.stationDone(user, id, file, skip, body?.opt !== undefined ? Number(body.opt) : undefined, { slide: body?.slide, size: body?.size });
  }
}
