import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { Caps } from '../auth/decorators/caps.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { PlanDraftService } from './plan-draft.service';

/**
 * rt504 — "Làm bài" inside the plan's day panel. Team only (checked in the
 * service: Super Admin or a Lumio support session), tenant from the token.
 */
@Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
@Caps('marketing')
@Controller('content/plan-sheet/draft')
export class PlanDraftController {
  constructor(private readonly drafts: PlanDraftService) {}

  /** rt597: the library as the trade's folders, checked against the plan ahead. Owner, manager or the Lumio team. */
  @Get('folders')
  folders(@CurrentUser() user: AuthenticatedUser) {
    return this.drafts.folders(user);
  }

  /** rt672: bookings by the plan's fifteen subjects, last three months. Declared before `:day` so it is not read as a day. */
  @Get('topic-results')
  topicResults(@CurrentUser() user: AuthenticatedUser) {
    return this.drafts.topicResults(user);
  }

  /** rt595: the week's drafts at a glance, and one approval for all that are finished. */
  @Get('week/:day')
  week(@CurrentUser() user: AuthenticatedUser, @Param('day') day: string) {
    return this.drafts.week(user, day);
  }

  @Post('week/:day/approve')
  approveWeek(@CurrentUser() user: AuthenticatedUser, @Param('day') day: string, @Body() body: { skip?: string[] }) {
    return this.drafts.approveWeek(user, day, body ?? {});
  }

  /** rt764: free pictures for the days this shop sends nothing for, on or off. Lumio's team only (checked in the service). */
  @Post('free-media')
  freeMedia(@CurrentUser() user: AuthenticatedUser, @Body() body: { enabled?: boolean }) {
    return this.drafts.setFree(user, body ?? {});
  }

  @Get(':day')
  view(@CurrentUser() user: AuthenticatedUser, @Param('day') day: string) {
    return this.drafts.view(user, day);
  }

  @Post(':day')
  draft(@CurrentUser() user: AuthenticatedUser, @Param('day') day: string) {
    return this.drafts.draft(user, day);
  }

  /** rt606: pick one of the drawn design options for the post open on the calendar. Team only. */
  @Post('post/:id/choose')
  choosePost(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: { opt?: number }) {
    return this.drafts.choosePost(user, id, body?.opt);
  }

  /** rt603: the same for the one post open on the calendar, by its id. Team only; drafts only. */
  /** rt698: correct ONE detail of this post's design (the design itself is kept) */
  @Post('post/:id/fix')
  fixPost(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: unknown) {
    return this.drafts.fixPost(user, id, body);
  }

  /** rt710: "Duyệt" for the ONE post open on the calendar — locks it at the day and hour it has. Team only; this salon's posts only. */
  @Post('post/:id/approve')
  approvePost(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.drafts.approvePost(user, id);
  }

  @Post('post/:id/redesign')
  redesignPost(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: { tpl?: unknown }) {
    return this.drafts.redesignPost(user, id, body?.tpl);
  }

  /** rt762: the video templates this post can be given. Team only; this salon's posts only. */
  @Get('post/:id/video-templates')
  videoTemplates(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.drafts.videoTemplates(user, id);
  }

  /** rt686: "Máy thiết kế bài này" — a plan draft with words only gets a design (library searched again, else designed word pictures). Team only; drafts only. */
  @Post('post/:id/design')
  designPost(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.drafts.designBare(user, id);
  }

  /** rt685: "Viết lại content" — the draft's words written again, pictures and design kept. Team only; drafts only. */
  @Post('post/:id/rewrite')
  rewritePost(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: { ask?: string }) {
    return this.drafts.rewrite(user, id, body ?? {});
  }

  /** rt648: throw the day's draft away and make it again from what the library holds now. Team only; drafts only. */
  @Post(':day/renew')
  renew(@CurrentUser() user: AuthenticatedUser, @Param('day') day: string) {
    return this.drafts.renew(user, day);
  }

  /** rt602: draw the post's picture or reel again from the same photos, by today's rules. Team only; drafts only. */
  @Post(':day/redesign')
  redesign(@CurrentUser() user: AuthenticatedUser, @Param('day') day: string) {
    return this.drafts.redesign(user, day);
  }

  @Post(':day/choose')
  choose(@CurrentUser() user: AuthenticatedUser, @Param('day') day: string, @Body() body: { opt?: number }) {
    return this.drafts.choose(user, day, body?.opt);
  }

  /** rt681: "Máy tự làm bài này" — a post asked for on any day from today on, with the staff's subject, sentence and files. Team only. */
  @Post(':day/request')
  request(@CurrentUser() user: AuthenticatedUser, @Param('day') day: string, @Body() body: unknown) {
    return this.drafts.request(user, day, body ?? {});
  }

  @Post(':day/finish')
  finish(@CurrentUser() user: AuthenticatedUser, @Param('day') day: string, @Body() body: { message?: string; media?: unknown[]; action?: string; time?: string; tiktok?: unknown }) {
    return this.drafts.finish(user, day, body ?? {});
  }
}
