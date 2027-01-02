import { BadRequestException, Body, Controller, Get, HttpCode, Param, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { BIG_UPLOAD, DropSpool, type InFile } from '../uploads/upload-spool';
import type { Response } from 'express';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { SUPPORT_ROLE } from '../support/support.service';
import { AutopilotService } from './autopilot.service';
import { RecipeLearnService } from './recipe-learn.service';
import { PlanDraftService } from './plan-draft.service';

/**
 * rt360: Lumio's spot check of autopilot posts — step 6 of the autopilot.
 * Platform staff only (Lumio support accounts and Super Admin): a salon's own
 * login never reaches this, and the queue carries no customer data, only the
 * posts themselves and the salon's name.
 */
@Controller('support')
export class AutopilotQaController {
  constructor(private readonly svc: AutopilotService, private readonly learn: RecipeLearnService, private readonly drafts: PlanDraftService) {}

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

  /** rt613: can the API draw by itself, and what has it drawn — shown on the designer-machine page */
  @Roles(SUPPORT_ROLE, UserRole.SUPER_ADMIN)
  @Get('autopilot-render/server')
  renderServer() { return this.svc.drawStatus(); }

  /** rt613: the looks the monthly refresh added to the library, and taking one out again */
  @Roles(SUPPORT_ROLE, UserRole.SUPER_ADMIN)
  @Get('design-recipes/learned')
  learnedLooks() { return this.learn.list(); }

  @Roles(SUPPORT_ROLE, UserRole.SUPER_ADMIN)
  @Post('design-recipes/learned/:key/remove')
  @HttpCode(200)
  removeLearned(@CurrentUser() user: AuthenticatedUser, @Param('key') key: string) { return this.learn.remove(user, String(key ?? '')); }

  @Roles(SUPPORT_ROLE, UserRole.SUPER_ADMIN)
  @Get('autopilot-render/todo')
  renderTodo() { return this.svc.stationTodo(); }

  /** rt745: the page has nothing left to draw and can film — a couple of waiting reels from before the hand-made look are queued for it */
  @Roles(SUPPORT_ROLE, UserRole.SUPER_ADMIN)
  @Post('autopilot-render/refresh-reels')
  @HttpCode(200)
  async refreshReels() { return { queued: await this.drafts.restyleReels() }; }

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
  @Post('autopilot-render/assets/:id/look')
  @HttpCode(200)
  renderLook(@Param('id') id: string, @Body() body: unknown) { return this.svc.stationLook(id, body); }

  @Roles(SUPPORT_ROLE, UserRole.SUPER_ADMIN)
  @Post('autopilot-render/:id')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', BIG_UPLOAD), DropSpool)
  renderDone(
    @CurrentUser() user: AuthenticatedUser, @Param('id') id: string,
    @UploadedFile() file: InFile | undefined,
    @Body() body: { skip?: string | boolean; opt?: string; slide?: string; size?: string; cut?: string },
  ) {
    const skip = body?.skip === true || body?.skip === 'true';
    if (!skip && !file) throw new BadRequestException('Thiếu file đã thiết kế.');
    return this.svc.stationDone(user, id, file, skip, body?.opt !== undefined ? Number(body.opt) : undefined, { slide: body?.slide, size: body?.size, cut: body?.cut });
  }
}
