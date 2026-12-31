import { BadRequestException, Body, Controller, Get, NotFoundException, Optional, Param, Post, Query, Res, UnauthorizedException, UseGuards } from '@nestjs/common';
import { PlanPinGuard, SkipPlanPin } from './plan-pin.guard';
import type { Response } from 'express';
import { Public } from '../auth/decorators/public.decorator';
import { RateLimit } from '../common/security/rate-limit.guard';
import { PostReviewService } from './post-review.service';
import { TrendPicksService } from './trends/trend-picks.service';
import { AdsProposalService } from './ads-proposal.service';
import { ClientProgramsService } from './client-programs.service';
import { ProgramPlaysService } from './program-plays.service';
import { cleanStrings, translateStrings } from '../common/ui-translate';
import { AiUsageService } from '../common/ai-usage.service';

/**
 * The group-chat door: everything the salon's review LINK can reach.
 *
 * No login — possession of the token is the credential, and the service
 * resolves it to exactly one tenant or to nothing (see post-review.ts for the
 * token's shape and its 30-day life). Every route re-resolves the token; a
 * revoked link dies mid-session, which is the point of revoking one.
 *
 * Rate-limited harder than the booking pages: nothing here is on a customer's
 * critical path, and a guessing attack against tokens should hit the wall
 * long before it hits the odds.
 */
@Public()
@UseGuards(PlanPinGuard)
@Controller('public/review')
export class PublicReviewController {
  constructor(private readonly review: PostReviewService, private readonly picks: TrendPicksService, @Optional() private readonly ads?: AdsProposalService, @Optional() private readonly usage?: AiUsageService, @Optional() private readonly programs?: ClientProgramsService, @Optional() private readonly plays?: ProgramPlaysService) {}

  private async tenantOf(token: string): Promise<string> {
    const tenantId = await this.review.resolveToken(String(token ?? ''));
    // One error for every failure mode: parse, unknown, revoked, expired.
    // A distinguishable "expired" tells a guesser they found a real tenant.
    if (!tenantId) throw new NotFoundException('Link không còn hiệu lực. Nhắn đội Lumio để nhận link mới nhé.');
    return tenantId;
  }

  /** rt494 — the PIN screen. Three segments: two-segment paths belong to the staff review page. */
  @Post(':token/pin/unlock')
  @SkipPlanPin()
  @RateLimit(10, 10 * 60_000)
  async unlock(@Param('token') token: string, @Body() body: { pin?: unknown }) {
    const r = await this.review.unlock(String(token ?? ''), body?.pin);
    if (!r) throw new UnauthorizedException('Mật khẩu chưa đúng. Hỏi lại đội Lumio giúp em nhé.');
    return r;
  }

  /** rt545 — the link in English: the page sends the Vietnamese lines it shows, gets them back in English. */
  @Post(':token/translate')
  @RateLimit(30, 60_000)
  async translate(@Param('token') token: string, @Body() body: { texts?: unknown; lang?: unknown }) {
    const tenantId = await this.tenantOf(token);
    if (body?.lang !== 'en') throw new BadRequestException('lang must be en');
    const texts = cleanStrings(body?.texts);
    if (!texts.length) return { map: {} };
    const map = await translateStrings(texts, undefined, (u) => this.usage?.record({ feature: 'plan-link-translate', tenantId, model: u.model ?? 'unknown', input: u.input ?? 0, output: u.output ?? 0, failed: false } as never));
    return { map };
  }

  @Get(':token')
  @RateLimit(60, 60_000)
  async feed(@Param('token') token: string) {
    return this.review.feed(await this.tenantOf(token));
  }

  @Post(':token/posts/:postId/approve')
  @RateLimit(20, 60_000)
  async approve(
    @Param('token') token: string,
    @Param('postId') postId: string,
    @Body() body: { name?: string },
  ) {
    const name = String(body?.name ?? '').trim();
    if (!name) throw new BadRequestException('Cho tiệm biết tên người duyệt nhé.');
    return this.review.approve(await this.tenantOf(token), postId, name, { notifyTeam: true });
  }

  /** A day of the month plan: "yes to this idea". Nothing is scheduled by it. */
  @Post(':token/plan/:day/approve')
  @RateLimit(40, 60_000)
  async approveIdea(@Param('token') token: string, @Param('day') day: string, @Body() body: { name?: string }) {
    const name = String(body?.name ?? '').trim();
    if (!name) throw new BadRequestException('Cho tiệm biết tên người duyệt nhé.');
    return this.review.decideIdea(await this.tenantOf(token), day, 'approved', name);
  }

  /** A day of the month plan: "change this", with what to change. */
  @Post(':token/plan/:day/change')
  @RateLimit(20, 60_000)
  async changeIdea(@Param('token') token: string, @Param('day') day: string, @Body() body: { name?: string; body?: string }) {
    const name = String(body?.name ?? '').trim();
    if (!name) throw new BadRequestException('Cho tiệm biết tên người góp ý nhé.');
    return this.review.decideIdea(await this.tenantOf(token), day, 'change', name, String(body?.body ?? ''));
  }

  @Get(':token/posts/:postId/comments')
  @RateLimit(60, 60_000)
  async comments(@Param('token') token: string, @Param('postId') postId: string) {
    return this.review.comments(await this.tenantOf(token), postId);
  }

  @Post(':token/posts/:postId/comments')
  @RateLimit(20, 60_000)
  async comment(
    @Param('token') token: string,
    @Param('postId') postId: string,
    @Body() body: { name?: string; body?: string },
  ) {
    return this.review.addComment(await this.tenantOf(token), postId, String(body?.name ?? ''), String(body?.body ?? ''));
  }

  // ---- rt344: trending samples the client can pick for the team to make ----

  /**
   * rt372: three segments on purpose. `GET public/review/:token/samples` has
   * the same shape as the customer review page's `GET public/review/:slug/:staffId`
   * (ReviewsModule, registered first), which answered "Salon not found" — so
   * the plan link never showed "Mẫu đang hot". The two-segment path stays for
   * old pages but is unreachable in practice.
   */
  @Get(':token/samples/all')
  @RateLimit(30, 60_000)
  async samplesAll(@Param('token') token: string) {
    return this.picks.samplesForLink(await this.tenantOf(token));
  }

  @Get(':token/samples')
  @RateLimit(30, 60_000)
  async samples(@Param('token') token: string) {
    return this.picks.samplesForLink(await this.tenantOf(token));
  }

  @Post(':token/samples/:trendId/pick')
  @RateLimit(20, 60_000)
  async pick(@Param('token') token: string, @Param('trendId') trendId: string, @Body() body: { name?: string; note?: string }) {
    return this.picks.pickFromLink(await this.tenantOf(token), trendId, String(body?.name ?? ''), String(body?.note ?? ''));
  }

  @Post(':token/samples/:trendId/unpick')
  @RateLimit(20, 60_000)
  async unpick(@Param('token') token: string, @Param('trendId') trendId: string) {
    return this.picks.unpickFromLink(await this.tenantOf(token), trendId);
  }

  // ---- the ads proposal: a budget to slide and a yes (three segments, see samples/all) ----

  @Get(':token/ads/view')
  @RateLimit(30, 60_000)
  async adsView(@Param('token') token: string) {
    const tenantId = await this.tenantOf(token);
    return this.ads ? this.ads.viewForLink(tenantId) : { proposal: null };
  }

  /** rt562: the client-programs table — only when the team switched it on. */
  @Get(':token/programs/view')
  @RateLimit(30, 60_000)
  async programsView(@Param('token') token: string) {
    const tenantId = await this.tenantOf(token);
    // rt733: the old table is never shown where the trade has a program: that one, or nothing until a person confirms the trade
    const plays = this.plays ? await this.plays.viewForLink(tenantId) : null;
    if (plays || (this.plays && await this.plays.covers(tenantId))) return { programs: null, plays };
    return { ...(this.programs ? await this.programs.viewForLink(tenantId) : { programs: null }), plays: null };
  }

  /** rt712: the owner picks and says yes, or asks for a change. */
  @Post(':token/programs/answer')
  @RateLimit(10, 60_000)
  async programsAnswer(@Param('token') token: string, @Body() body: Record<string, unknown>) {
    const tenantId = await this.tenantOf(token);
    if (!this.plays) throw new NotFoundException('Chương trình này không còn hiệu lực. Anh/chị vui lòng nhắn đội Lumio.');
    return this.plays.answerFromLink(tenantId, body);
  }

  /** rt753: the owner changes one line, answers Lumio's offer, or asks to pause it. A preview writes nothing. */
  @Post(':token/programs/edit')
  @RateLimit(20, 60_000)
  async programsEdit(@Param('token') token: string, @Body() body: Record<string, unknown>) {
    const tenantId = await this.tenantOf(token);
    if (!this.plays) throw new NotFoundException('Chương trình này không còn hiệu lực. Anh/chị vui lòng nhắn đội Lumio.');
    return this.plays.editFromLink(tenantId, body);
  }

  /** rt381: the proposal read aloud (Vietnamese AI voice) — no voice needed on the owner's device. */
  @Get(':token/ads/voice')
  @RateLimit(6, 60_000)
  async adsVoice(@Param('token') token: string, @Query('budget') budget: string, @Query('lang') lang: string, @Res() res: Response) {
    const tenantId = await this.tenantOf(token);
    if (!this.ads) throw new NotFoundException('Không có kế hoạch quảng cáo.');
    let wav: Buffer;
    try { wav = await this.ads.voiceFor(tenantId, budget, lang); } catch (e) {
      if (e instanceof NotFoundException) throw e;
      throw new BadRequestException('Chưa đọc được lúc này, thử lại sau ít phút.');
    }
    res.set({ 'Content-Type': 'audio/wav', 'Content-Length': String(wav.length), 'Cache-Control': 'private, max-age=3600' });
    res.end(wav);
  }

  @Post(':token/ads/decide')
  @RateLimit(10, 60_000)
  async adsDecide(@Param('token') token: string, @Body() body: { name?: string; budget?: number; choice?: string }) {
    const tenantId = await this.tenantOf(token);
    if (!this.ads) throw new NotFoundException('Không có kế hoạch quảng cáo.');
    return this.ads.decideFromLink(tenantId, body);
  }
}
