import { Body, Controller, Get, Post } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { AutopilotService } from './autopilot.service';
import { PlanDraftService } from './plan-draft.service';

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
  constructor(private readonly drafts: PlanDraftService, private readonly bin: AutopilotService) {}

  @Get()
  view(@CurrentUser() user: AuthenticatedUser) { return this.drafts.inbox(user); }

  @Post('assets')
  async add(@CurrentUser() user: AuthenticatedUser, @Body() body: { items?: unknown; folder?: unknown; before?: unknown }) {
    await this.drafts.inboxGate(user);
    return this.bin.addAssets(user, body ?? {});
  }
}
