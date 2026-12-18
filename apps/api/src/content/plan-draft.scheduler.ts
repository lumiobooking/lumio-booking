import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PlanDraftService } from './plan-draft.service';

/**
 * rt504: once a day (UTC 02:00, an hour after the month plan fills itself),
 * the plan's subjects for the coming week become draft posts.
 * PLAN_DRAFT_SWEEP=false turns it off; off outside production by default.
 */
@Injectable()
export class PlanDraftScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PlanDraftScheduler.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  constructor(private readonly drafts: PlanDraftService) {}

  onModuleInit() {
    const on = process.env.PLAN_DRAFT_SWEEP ?? (process.env.NODE_ENV === 'production' ? 'true' : 'false');
    if (on !== 'true') return;
    this.timer = setInterval(() => void this.tick(), 60 * 60 * 1000);
    this.timer.unref?.();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  private async tick() {
    if (this.running || new Date().getUTCHours() !== 2) return;
    this.running = true;
    try { const n = await this.drafts.sweep(); if (n) this.logger.log(`Plan drafts: ${n} posts drafted.`); }
    catch (e) { this.logger.warn(`Plan draft sweep: ${(e as Error).message}`); }
    finally { this.running = false; }
  }
}
