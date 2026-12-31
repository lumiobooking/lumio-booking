import { BadRequestException, Body, Controller, Get, Headers, NotFoundException, Optional, Param, Post, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { BIG_UPLOAD, DropSpool, type InFile } from '../uploads/upload-spool';
import { UserRole } from '@prisma/client';
import { Public } from '../auth/decorators/public.decorator';
import { RateLimit } from '../common/security/rate-limit.guard';
import type { AuthenticatedUser } from '../common/tenant/tenant-context';
import { PlanPinGuard } from './plan-pin.guard';
import { PostReviewService } from './post-review.service';
import { PlanDraftService } from './plan-draft.service';
import { AutopilotService } from './autopilot.service';
import { UploadsService } from '../uploads/uploads.service';
import { DirectUploadService } from './direct-upload.service';
import { PhotoDropService } from './photo-drop.service';

/**
 * rt659 — THE SHOP SENDS ITS PHOTOS FROM THE LINK IT ALREADY OPENS.
 *
 * Owners live on the plan link (assessment, approvals, calendar); most never sign in to the software. "Gửi ảnh,
 * video" is now a tab there: the same boxes as the signed-in page (/salon/media), the same library, the same checks.
 *
 * The door is the link's own: the token resolves to exactly one tenant or to nothing, and every route needs the key
 * the PIN screen hands out (PlanPinGuard). The tenant NEVER comes from the request body. A file sent here is only
 * material: nothing is posted without the team's draft and an approval, and a face is held until consent.
 */
export function linkOwner(tenantId: string): AuthenticatedUser {
  return { userId: undefined, email: 'plan-link', role: UserRole.SALON_ADMIN, tenantId } as unknown as AuthenticatedUser;
}

type Upload = { buffer: Buffer; mimetype?: string; originalname?: string } | undefined;

@Public()
@UseGuards(PlanPinGuard)
@Controller('public/review')
export class PublicMediaController {
  constructor(
    private readonly review: PostReviewService,
    private readonly drafts: PlanDraftService,
    private readonly bin: AutopilotService,
    private readonly uploads: UploadsService,
    @Optional() private readonly direct?: DirectUploadService,
    @Optional() private readonly drop?: PhotoDropService,
  ) {}

  private async tenantOf(token: string): Promise<string> {
    const tenantId = await this.review.resolveToken(String(token ?? ''));
    if (!tenantId) throw new NotFoundException('Link không còn hiệu lực. Nhắn đội Lumio để nhận link mới nhé.');
    return tenantId;
  }

  /**
   * What Lumio is waiting for and the trade's boxes — the same view as the owner's signed-in page.
   * Three segments on purpose (rt372): a two-segment GET here is answered by the customer review page's
   * `public/review/:slug/:staffId` first, with "Salon not found" — which is what rt659 shipped with.
   */
  @Get(':token/media/view')
  @RateLimit(60, 60_000)
  async view(@Param('token') token: string) {
    const tenantId = await this.tenantOf(token);
    const view = await this.drafts.inbox(linkOwner(tenantId));
    // rt676: the QR and the link the owner hands to the staff — this link's own shop, and only where sending is open
    const drop = view.open && this.drop ? await this.drop.linkFor(tenantId).catch(() => null) : null;
    return { ...view, drop };
  }

  @Post(':token/media/photo')
  @RateLimit(300, 10 * 60_000)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 15_000_000 } }))
  async photo(@Param('token') token: string, @UploadedFile() file: Upload, @Body() body: { phash?: unknown }) {
    const tenantId = await this.tenantOf(token);
    await this.drafts.inboxGate(linkOwner(tenantId));
    if (!file) throw new BadRequestException('Chưa chọn được file.');
    if (!String(file.mimetype ?? '').startsWith('image/') && !/\.(png|jpe?g|webp)$/i.test(String(file.originalname ?? ''))) throw new BadRequestException('Chỉ nhận ảnh (PNG/JPG/WebP).');
    const out = await this.uploads.uploadFile(tenantId, file, { userId: null, staff: false, phash: typeof body?.phash === 'string' ? body.phash : null });
    return { url: out.url };
  }

  @Post(':token/media/video')
  @RateLimit(30, 10 * 60_000)
  @UseInterceptors(FileInterceptor('file', BIG_UPLOAD), DropSpool)
  async video(@Param('token') token: string, @UploadedFile() file: InFile, @Body() body: { phash?: unknown }) {
    const tenantId = await this.tenantOf(token);
    await this.drafts.inboxGate(linkOwner(tenantId));
    if (!file) throw new BadRequestException('Chưa chọn được file.');
    if (!String(file.mimetype ?? '').startsWith('video/') && !/\.(mp4|mov|m4v|webm)$/i.test(String(file.originalname ?? ''))) throw new BadRequestException('Chỉ nhận video (MP4/MOV/WebM).');
    const out = await this.uploads.uploadFile(tenantId, file, { userId: null, staff: false, phash: typeof body?.phash === 'string' ? body.phash : null });
    return { url: out.url };
  }

  // ---- rt661: a clip straight to Drive (see direct-upload.service.ts). Three segments or more, always. ----

  @Post(':token/media/video/session')
  @RateLimit(120, 10 * 60_000)
  async session(@Param('token') token: string, @Body() body: { mime?: unknown; size?: unknown; folder?: unknown }, @Headers('origin') origin?: string) {
    const tenantId = await this.tenantOf(token);
    await this.drafts.inboxGate(linkOwner(tenantId));
    if (!this.direct) return { direct: false as const };
    return this.direct.session(tenantId, body ?? {}, String(origin ?? ''));
  }

  @Post(':token/media/video/import')
  @RateLimit(120, 10 * 60_000)
  async importClip(@Param('token') token: string, @Body() body: { fileId?: unknown; folder?: unknown }) {
    const tenantId = await this.tenantOf(token);
    await this.drafts.inboxGate(linkOwner(tenantId));
    if (!this.direct) throw new BadRequestException('Google Drive chưa kết nối.');
    return this.direct.import(tenantId, body ?? {});
  }

  @Get(':token/media/video/import/:jobId')
  @RateLimit(600, 10 * 60_000)
  async importStatus(@Param('token') token: string, @Param('jobId') jobId: string) {
    const tenantId = await this.tenantOf(token);
    if (!this.direct) throw new BadRequestException('Không tìm thấy tiến trình này.');
    return this.direct.status(tenantId, jobId);
  }

  /** Into the library, in the box the owner tapped. The gate first: a shop Lumio keeps no plan for cannot send. */
  @Post(':token/media/assets')
  @RateLimit(300, 10 * 60_000)
  async add(@Param('token') token: string, @Body() body: { items?: unknown; folder?: unknown; before?: unknown; inDrive?: unknown }) {
    const owner = linkOwner(await this.tenantOf(token));
    await this.drafts.inboxGate(owner);
    return this.bin.addAssets(owner, { items: body?.items, folder: body?.folder, before: body?.before, inDrive: body?.inDrive });
  }
}
