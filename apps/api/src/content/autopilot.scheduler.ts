import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { AutopilotService } from './autopilot.service';
import { AiAnswersService } from './ai-answers.service';
import { SiteArticlesService } from './site-articles.service';
import { GoogleSetupService } from './google-setup.service';
import { RecipeLearnService } from './recipe-learn.service';

/**
 * rt357: the autopilot's clock. Every 30 minutes: read the items salons have
 * poured in, and keep this week and next filled. It calls a paid model, so it
 * sits behind the same switch as the content planner (CONTENT_PLANNER_ENABLED).
 * Publishing is NOT here — the minute sweep in ContentScheduler sends posts,
 * and it holds every autopilot post until it is approved.
 */
@Injectable()
export class AutopilotScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AutopilotScheduler.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private drawTimer: NodeJS.Timeout | null = null;

  constructor(private readonly autopilot: AutopilotService, @Optional() private readonly answers?: AiAnswersService, @Optional() private readonly articles?: SiteArticlesService, @Optional() private readonly google?: GoogleSetupService, @Optional() private readonly learn?: RecipeLearnService) {}

  onModuleInit() {
    const enabled = process.env.CONTENT_PLANNER_ENABLED ?? (process.env.NODE_ENV === 'production' ? 'true' : 'false');
    if (enabled !== 'true') return;
    setTimeout(() => void this.tick(), 4 * 60 * 1000).unref?.();
    this.timer = setInterval(() => void this.tick(), 30 * 60 * 1000);
    this.timer.unref?.();
    this.logger.log('Content autopilot on (every 30 minutes).');
    // rt612: every 5 minutes the API draws the photo posts no browser has drawn (no AI in this; it is one cheap query when nothing waits)
    this.drawTimer = setInterval(() => void this.autopilot.serverDraw().then((n) => { if (n) this.logger.log(`Drew ${n} post design(s) on the server.`); }).catch((e) => this.logger.warn(`server draw: ${String(e)}`)), 5 * 60 * 1000);
    this.drawTimer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    if (this.drawTimer) clearInterval(this.drawTimer);
  }

  private async tick() {
    if (this.running) return;
    this.running = true;
    try {
      await this.autopilot.sweep();
      // rt412: once a week, one of a salon's live answers becomes a post (only where the owner switched that on).
      const n = (await this.answers?.postDue().catch((e) => { this.logger.warn(`answers post: ${String(e)}`); return 0; })) ?? 0;
      if (n) this.logger.log(`Planned ${n} question-and-answer post(s).`);
      // rt413: website articles — plan the owner's days ahead and write the ones that are near.
      const w = (await this.articles?.sweep().catch((e) => { this.logger.warn(`site articles: ${String(e)}`); return 0; })) ?? 0;
      if (w) this.logger.log(`Wrote ${w} website article(s).`);
      // rt423: sites not yet connected to Search Console / GA4 — try the next step.
      const g = (await this.google?.sweep().catch((e) => { this.logger.warn(`google setup: ${String(e)}`); return 0; })) ?? 0;
      if (g) this.logger.log(`Google setup advanced for ${g} salon(s).`);
      // rt613: once a calendar month the design library asks for new looks (two model calls a month for the whole platform; every other tick this is one read)
      await this.learn?.runMonthly().catch((e) => this.logger.warn(`recipe refresh: ${String(e)}`));
    } catch (e) { this.logger.warn(`autopilot sweep: ${String(e)}`); } finally { this.running = false; }
  }
}
