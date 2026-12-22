import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { TeamOnlyGuard } from './team-only.guard';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { GrowthService } from './growth.service';
import { VisibilityService } from './visibility.service';

/**
 * rt430 — the salon's growth book. Read-only: every number is counted from the
 * salon's own rows, scoped to the signed-in salon (or the salon a Lumio staff
 * member is supporting). Staff of a salon do not see the money.
 */
@Roles(UserRole.SALON_ADMIN, UserRole.SUPER_ADMIN)
// rt495: Lumio team only (Super Admin, or support with the marketing permission). Hidden from the salon's own accounts.
@UseGuards(TeamOnlyGuard)
@Controller('growth')
export class GrowthController {
  constructor(private readonly svc: GrowthService, private readonly vis: VisibilityService) {}

  @Get()
  view(@CurrentUser() user: AuthenticatedUser, @Query('month') month?: string) { return this.svc.view(user, month ?? null); }

  /** rt460 — the month's ad spend in cents, per platform (the specialist enters it). */
  @Patch('ad-spend')
  adSpend(@CurrentUser() user: AuthenticatedUser, @Body() body: { month?: unknown; meta?: unknown; google?: unknown }) { return this.svc.setAdSpend(user, body ?? {}); }

  /** rt459 — the specialist marks a rollout step (done / doing / todo / waiting on the salon) with a note. */
  @Patch('rollout/:key')
  markStep(@CurrentUser() user: AuthenticatedUser, @Param('key') key: string, @Body() body: { status?: unknown; note?: unknown }) { return this.svc.markStep(user, key, body ?? {}); }

  /** rt475 — the team's to-do list for this salon ("Việc tuần này"); done tasks show in the client's report. */
  /** rt480: the 90-day plan — start day, goals, note. */
  @Patch('plan')
  savePlan(@CurrentUser() user: AuthenticatedUser, @Body() body: Record<string, unknown>) { return this.svc.savePlan(user, body ?? {}); }

  /** rt528 — booking on Lumio, or measured by contacts (auto | booking | walkin). */
  /** rt536 — the business brief: what is sold, to whom, how they buy. The plan is written from it. */
  @Get('brief')
  brief(@CurrentUser() user: AuthenticatedUser) { return this.svc.getBrief(user); }

  @Patch('brief')
  setBrief(@CurrentUser() user: AuthenticatedUser, @Body() body: Record<string, unknown>) { return this.svc.setBrief(user, body ?? {}); }

  @Patch('mode')
  setMode(@CurrentUser() user: AuthenticatedUser, @Body() body: { mode?: string }) { return this.svc.setMode(user, body?.mode); }

  /** rt527 — the team's hand edits on the client's report (summary, notes, hidden sections, steps). */
  @Patch('overrides')
  patchOverrides(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) { return this.svc.patchOverrides(user, body); }

  @Post('overrides/undo')
  @HttpCode(200)
  undoOverrides(@CurrentUser() user: AuthenticatedUser) { return this.svc.undoOverrides(user); }

  /** rt498 — mark a problem the owner told the team about (the numbers cannot always show it). */
  @Patch('content-focus')
  markFocus(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) { return this.svc.markFocus(user, body); }

  /** rt499 — "Điền gợi ý": the month's suggestions into the team's plan (empty days only), and the posts already scheduled. */
  @Post('plan-fill')
  @HttpCode(200)
  // rt573: the team pressed "Điền lộ trình" — route days still carrying the route's brief are laid out again to the package
  fillPlan(@CurrentUser() user: AuthenticatedUser, @Body() body: { month?: unknown }) { return this.svc.fillPlan(user, body?.month, true); }

  /** rt547 — posts a month by the salon's package; the route follows it (old untouched days are taken back). */
  @Get('posts-per-month')
  async perMonth(@CurrentUser() user: AuthenticatedUser) {
    const pkg = await this.svc.postPackage(this.svc.scopeOf(user));
    const now = new Date(); const days = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
    return { perMonth: (await this.svc.monthPackage(this.svc.scopeOf(user), days)).perMonth, week: pkg.week };
  }

  @Patch('posts-per-month')
  async setPerMonth(@CurrentUser() user: AuthenticatedUser, @Body() body: { perMonth?: unknown; week?: unknown; month?: unknown }) {
    const r = await this.svc.setPostsPerMonth(this.svc.scopeOf(user), user.userId, body?.perMonth, body?.week);
    const fill = await this.svc.fillPlan(user, body?.month, true);
    return { ...r, fill };
  }

  @Get('tasks')
  tasks(@CurrentUser() user: AuthenticatedUser) { return this.svc.tasks(user); }

  @Post('tasks')
  addTask(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) { return this.svc.addTask(user, body); }

  @Patch('tasks/:id')
  updateTask(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: unknown) { return this.svc.updateTask(user, id, body); }

  @Delete('tasks/:id')
  removeTask(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.svc.removeTask(user, id); }

  /** rt447 — Google Maps position, the 5×5 area grid and AI mentions (latest measurement). */
  @Get('visibility')
  visibility(@CurrentUser() user: AuthenticatedUser) { return this.vis.viewFor(user); }

  /** Measure now (at most once in 20 hours; a measurement costs DataForSEO calls). */
  @Post('visibility/scan')
  @HttpCode(200)
  scan(@CurrentUser() user: AuthenticatedUser) { return this.vis.scanNow(user); }

  /** The keywords to measure (up to 4); empty = the ones Lumio picks for the trade. */
  @Patch('visibility/keywords')
  keywords(@CurrentUser() user: AuthenticatedUser, @Body() body: { keywords?: unknown }) { return this.vis.setKeywords(user, body?.keywords); }
}
