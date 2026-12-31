import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';
import { UserRole } from '@prisma/client';
import { UploadsService } from './uploads.service';
import { MediaGuardService } from './media-guard.service';
import { StoreSweepService } from './store-sweep.service';
import { StoreMoveService } from './store-move.service';
import { BIG_UPLOAD, DropSpool, type InFile } from './upload-spool';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';

class UploadDto {
  @IsString() @MaxLength(4_500_000) dataUrl!: string; // compressed image, base64 data URL
  /** A post photo: run the wrong-salon check (fingerprint + what the picture shows). */
  @IsOptional() @IsBoolean() check?: boolean;
  /** 64-bit perceptual hash from the browser (16 hex). */
  @IsOptional() @IsString() @MaxLength(32) phash?: string;
}

/** Who is uploading, for the wrong-salon check (./media-guard). */
function guardCtx(user: AuthenticatedUser, phash?: unknown) {
  return {
    userId: user.userId,
    staff: Boolean(user.supportSession) || user.role === UserRole.SUPER_ADMIN,
    phash: typeof phash === 'string' ? phash : null,
  };
}

@Controller('uploads')
export class UploadsController {
  constructor(private readonly uploads: UploadsService, private readonly guard: MediaGuardService, private readonly sweep: StoreSweepService, private readonly move: StoreMoveService) {}

  /** Any salon admin may upload a photo (goes to platform-configured storage). */
  @Roles(UserRole.SALON_ADMIN)
  @Post('service-photo')
  async servicePhoto(@CurrentUser() user: AuthenticatedUser, @Body() dto: UploadDto) {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) throw new BadRequestException('No salon in scope.');
    if (dto.check) return this.uploads.uploadDataUrlChecked(tenantId, dto.dataUrl, guardCtx(user, dto.phash));
    const url = await this.uploads.uploadDataUrl(tenantId, dto.dataUrl);
    return { url };
  }

  /**
   * "Yes, this IS this salon's file" — after a wrong-salon warning. Nothing
   * changes but the audit log: who looked, and said so.
   */
  @Roles(UserRole.SALON_ADMIN)
  @Post('guard/ack')
  guardAck(@CurrentUser() user: AuthenticatedUser, @Body() body: { sha256?: string }) {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) throw new BadRequestException('No salon in scope.');
    return this.guard.acknowledge(tenantId, user.userId, String(body?.sha256 ?? ''));
  }

  /**
   * A photo or a clip straight off a phone.
   *
   * SALON_ADMIN, deliberately: the shop that just filmed the thing the team
   * asked for is the one uploading it, and the alternative is a file in a group
   * chat at eleven at night with nothing saying which suggestion it answers.
   * Multipart rather than a data URL because a thirty-second clip is thirty to
   * eighty megabytes and base64 makes it a third bigger again.
   */
  @Roles(UserRole.SALON_ADMIN)
  @Post('media')
  @UseInterceptors(FileInterceptor('file', BIG_UPLOAD), DropSpool)
  async media(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: InFile | undefined,
    @Body() body: { phash?: string },
  ) {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) throw new BadRequestException('No salon in scope.');
    if (!file) throw new BadRequestException('Chưa chọn được file.');
    return this.uploads.storeMedia(tenantId, file, guardCtx(user, body?.phash));
  }

  /**
   * A clip for a scheduled post — Facebook, Instagram Reels, TikTok.
   *
   * Different from `media` above on purpose: that one files the shop's raw
   * footage in Drive (a Drive link, which Meta and TikTok cannot fetch).
   * A post needs a plain public https address that the platforms' servers
   * can pull the bytes from, so this one always goes to the public host.
   * The Drive archive still gets its copy later, from the post row
   * (social-publish archiveToDrive).
   */
  @Roles(UserRole.SALON_ADMIN)
  @Post('post-video')
  @UseInterceptors(FileInterceptor('file', BIG_UPLOAD), DropSpool)
  async postVideo(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: InFile | undefined,
    @Body() body: { phash?: string },
  ) {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) throw new BadRequestException('No salon in scope.');
    if (!file) throw new BadRequestException('Chưa chọn được file.');
    const declared = String(file.mimetype ?? '');
    const byName = /\.(mp4|mov|m4v|webm)$/i.test(String(file.originalname ?? ''));
    if (!declared.startsWith('video/') && !byName) throw new BadRequestException('Chỉ nhận video (MP4/MOV/WebM).');
    return this.uploads.uploadFile(tenantId, file, guardCtx(user, body?.phash));
  }

  /**
   * rt749: the same clip without passing through this server. `start` answers with an address of the media store that takes
   * exactly this file, for this shop, for an hour; the browser sends the bytes there; `done` looks at what arrived and
   * answers like post-video does. `start` answering { url: null } means "send it the old way".
   */
  @Roles(UserRole.SALON_ADMIN)
  @Post('direct/start')
  @HttpCode(200)
  directStart(@CurrentUser() user: AuthenticatedUser, @Body() body: { name?: unknown; type?: unknown; size?: unknown }) {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) throw new BadRequestException('No salon in scope.');
    return this.uploads.directStart(tenantId, body ?? {});
  }

  @Roles(UserRole.SALON_ADMIN)
  @Post('direct/done')
  @HttpCode(200)
  directDone(@CurrentUser() user: AuthenticatedUser, @Body() body: { file?: unknown; phash?: string }) {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) throw new BadRequestException('No salon in scope.');
    return this.uploads.directDone(tenantId, String(body?.file ?? ''), guardCtx(user, body?.phash));
  }

  /**
   * rt337: a finished picture for a post — what Ngọc (the AI office's image
   * desk) draws in the browser from the salon's own photos. Like post-video,
   * it goes to the public host, because Meta's servers must fetch it.
   */
  @Roles(UserRole.SALON_ADMIN)
  @Post('post-image')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 15_000_000 } }))
  async postImage(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: { buffer: Buffer; mimetype?: string; originalname?: string } | undefined,
    @Body() body: { phash?: string },
  ) {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) throw new BadRequestException('No salon in scope.');
    if (!file) throw new BadRequestException('Chưa chọn được file.');
    const declared = String(file.mimetype ?? '');
    const byName = /\.(png|jpe?g|webp)$/i.test(String(file.originalname ?? ''));
    if (!declared.startsWith('image/') && !byName) throw new BadRequestException('Chỉ nhận ảnh (PNG/JPG/WebP).');
    return this.uploads.uploadFile(tenantId, file, guardCtx(user, body?.phash));
  }

  /**
   * A Google Drive link → a file on the public host, in the background.
   * For the clip that is too big to upload from the browser: the server
   * pulls it from Drive and streams it to hosting; the screen polls.
   */
  @Roles(UserRole.SALON_ADMIN)
  @Post('import-drive')
  importDrive(@CurrentUser() user: AuthenticatedUser, @Body() body: { url?: string }) {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) throw new BadRequestException('No salon in scope.');
    return this.uploads.importFromDrive(tenantId, String(body?.url ?? ''), guardCtx(user));
  }

  @Roles(UserRole.SALON_ADMIN)
  @Get('import-drive/:jobId')
  importDriveStatus(@CurrentUser() user: AuthenticatedUser, @Param('jobId') jobId: string) {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) throw new BadRequestException('No salon in scope.');
    return this.uploads.importStatus(tenantId, jobId);
  }

  /**
   * The same file, in pieces — see ./chunk-store for why.
   *
   * `uploadId` is minted by the phone (a UUID) so a resume after the app was
   * closed can name the upload it is continuing. It is scoped under the tenant
   * on disk, so one salon's id can never touch another's pieces.
   */
  @Roles(UserRole.SALON_ADMIN)
  @Post('media/chunk')
  @UseInterceptors(FileInterceptor('chunk', { limits: { fileSize: 9_000_000 } }))
  async mediaChunk(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() chunk: { buffer: Buffer } | undefined,
    @Body() body: { uploadId?: string; index?: string },
  ) {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) throw new BadRequestException('No salon in scope.');
    if (!chunk?.buffer) throw new BadRequestException('Mảnh rỗng.');
    return this.uploads.receiveChunk(tenantId, { uploadId: String(body?.uploadId ?? ''), index: Number(body?.index), buf: chunk.buffer });
  }

  @Roles(UserRole.SALON_ADMIN)
  @Get('media/chunk/:uploadId')
  mediaChunkStatus(@CurrentUser() user: AuthenticatedUser, @Param('uploadId') uploadId: string) {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) throw new BadRequestException('No salon in scope.');
    return this.uploads.chunkStatus(tenantId, uploadId);
  }

  @Roles(UserRole.SALON_ADMIN)
  @Delete('media/chunk/:uploadId')
  mediaChunkDrop(@CurrentUser() user: AuthenticatedUser, @Param('uploadId') uploadId: string) {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) throw new BadRequestException('No salon in scope.');
    return this.uploads.dropChunks(tenantId, uploadId);
  }

  @Roles(UserRole.SALON_ADMIN)
  @Post('media/finish')
  mediaFinish(@CurrentUser() user: AuthenticatedUser, @Body() body: { uploadId?: string; total?: number; mime?: string; name?: string; phash?: string }) {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) throw new BadRequestException('No salon in scope.');
    return this.uploads.finishChunks(tenantId, {
      uploadId: String(body?.uploadId ?? ''), total: Number(body?.total), mime: String(body?.mime ?? ''), name: body?.name,
    }, guardCtx(user, body?.phash));
  }

  /** Frontend asks whether storage exists — if not, it keeps the inline fallback. */
  @Roles(UserRole.SALON_ADMIN, UserRole.SUPER_ADMIN)
  @Get('storage/status')
  status() {
    return this.uploads.status();
  }

  /** Super Admin: test the FTP credentials. */
  @Roles(UserRole.SUPER_ADMIN)
  @Post('storage/test')
  test() {
    return this.uploads.test();
  }

  /** rt744 — Super Admin: Cloudflare R2, switching to it, and bringing the old files over. No key is ever sent back. */
  @Roles(UserRole.SUPER_ADMIN)
  @Get('storage/r2')
  r2View() { return this.move.view(); }
  @Roles(UserRole.SUPER_ADMIN)
  @Post('storage/r2/setup')
  r2Setup(@CurrentUser() user: AuthenticatedUser, @Body() body: Record<string, unknown>) { return this.move.setup(body ?? {}, user.userId ?? null); }
  @Roles(UserRole.SUPER_ADMIN)
  @Post('storage/r2/move')
  r2Move(@CurrentUser() user: AuthenticatedUser, @Body() body: { on?: unknown }) { return body?.on === false ? this.move.stopMove(user.userId ?? null) : this.move.startMove(user.userId ?? null); }
  @Roles(UserRole.SUPER_ADMIN)
  @Post('storage/r2/confirm-old')
  r2ConfirmOld(@CurrentUser() user: AuthenticatedUser) { return this.move.confirmOld(user.userId ?? null); }
  @Roles(UserRole.SUPER_ADMIN)
  @Post('storage/r2/budget')
  r2Budget(@Body() body: { usd?: unknown }) { return this.move.setBudget(body?.usd); }

  /** rt744 — Super Admin: what fills the media host, and clearing what nothing uses. */
  @Roles(UserRole.SUPER_ADMIN)
  @Get('storage/sweep')
  sweepView() { return this.sweep.view(); }
  @Roles(UserRole.SUPER_ADMIN)
  @Post('storage/sweep/count')
  sweepCount() { return this.sweep.startCount(); }
  @Roles(UserRole.SUPER_ADMIN)
  @Post('storage/sweep/clean')
  sweepClean(@CurrentUser() user: AuthenticatedUser) { return this.sweep.startClean(user.userId ?? null); }
  @Roles(UserRole.SUPER_ADMIN)
  @Post('storage/sweep/auto')
  sweepAuto(@CurrentUser() user: AuthenticatedUser, @Body() body: { on?: unknown }) { return this.sweep.setAuto(body?.on === true, user.userId ?? null); }
}
