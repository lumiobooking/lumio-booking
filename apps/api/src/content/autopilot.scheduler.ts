import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { AutopilotService } from './autopilot.service';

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

  constructor(private readonly autopilot: AutopilotService) {}

  onModuleInit() {
    const enabled = process.env.CONTENT_PLANNER_ENABLED ?? (process.env.NODE_ENV === 'production' ? 'true' : 'false');
    if (enabled !== 'true') return;
    setTimeout(() => void this.tick(), 4 * 60 * 1000).unref?.();
    this.timer = setInterval(() => void this.tick(), 30 * 60 * 1000);
    this.timer.unref?.();
    this.logger.log('Content autopilot on (every 30 minutes).');
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick() {
    if (this.running) return;
    this.running = true;
    try { await this.autopilot.sweep(); } catch (e) { this.logger.warn(`autopilot sweep: ${String(e)}`); } finally { this.running = false; }
  }
}
