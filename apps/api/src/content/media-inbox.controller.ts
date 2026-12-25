import { BadRequestException, Body, Controller, Get, Headers, Optional, Param, Post } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { AutopilotService } from './autopilot.service';
import { PlanDraftService } from './plan-draft.service';
import { DirectUploadService } from './direct-upload.service';
import { PhotoDropService } from './photo-drop.service';

/**
 * rt647 — "Gửi ảnh, video cho Lumio": the shop owner's own door into the library.
 *
 * Not behind the AI office switch (that switch hides the team's working pages; this is the one page a shop needs so
 * Lumio can post for it). Owner only — the upload endpoints it uses are owner-only too. The tenant comes from the
 * token; no route takes a tenant id. Files go in by the library's own `addAssets`, so the limit on waiting files,
 * the duplicate check, the reading and the audit line are the same as for the team.
 */
@Roles(UserRole.SALON_ADMIN)
@Controller('media-inbox')
export class MediaInboxController {
  constructor(private readonly drafts: PlanDraftService, private readonly bin: AutopilotService, @Optional() private readonly direct?: DirectUploadService, @Optional() private readonly drop?: PhotoDropService) {}

  @Get()
  async view(@CurrentUser() user: AuthenticatedUser) {
    const view = await this.drafts.inbox(user);
    // rt676: the QR and the link the owner hands to the staff (the tenant is the token's)
    const drop = view.open && this.drop && user.tenantId ? await this.drop.linkFor(user.tenantId).catch(() => null) : null;
    return { ...view, drop };
  }

  @Post('assets')
  async add(@CurrentUser() user: AuthenticatedUser, @Body() body: { items?: unknown; folder?: unknown; before?: unknown }) {
    await this.drafts.inboxGate(user);
    return this.bin.addAssets(user, body ?? {});
  }

  // ---- rt661: a clip straight to Drive (direct-upload.service.ts). The tenant is the token's. ----

  @Post('video/session')
  async session(@CurrentUser() user: AuthenticatedUser, @Body() body: { mime?: unknown; size?: unknown; folder?: unknown }, @Headers('origin') origin?: string) {
    await this.drafts.inboxGate(user);
    if (!this.direct || !user.tenantId) return { direct: false as const };
    return this.direct.session(user.tenantId, body ?? {}, String(origin ?? ''));
  }

  @Post('video/import')
  async importClip(@CurrentUser() user: AuthenticatedUser, @Body() body: { fileId?: unknown; folder?: unknown }) {
    await this.drafts.inboxGate(user);
    if (!this.direct || !user.tenantId) throw new BadRequestException('Google Drive chưa kết nối.');
    return this.direct.import(user.tenantId, body ?? {});
  }

  @Get('video/import/:jobId')
  async importStatus(@CurrentUser() user: AuthenticatedUser, @Param('jobId') jobId: string) {
    await this.drafts.inboxGate(user);
    if (!this.direct || !user.tenantId) throw new BadRequestException('Không tìm thấy tiến trình này.');
    return this.direct.status(user.tenantId, jobId);
  }
}
