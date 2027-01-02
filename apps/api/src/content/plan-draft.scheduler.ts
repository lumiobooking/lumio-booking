import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PlanDraftService } from './plan-draft.service';
import { FILL_EVERY_MIN } from './library-fill';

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
  /** rt739: when the library was last looked at, and the shops to look at again */
  private fillTimer: NodeJS.Timeout | null = null;
  private filling = false;
  private lookedAt: Date | null = null;
  private later: string[] = [];
  constructor(private readonly drafts: PlanDraftService) {}

  onModuleInit() {
    const on = process.env.PLAN_DRAFT_SWEEP ?? (process.env.NODE_ENV === 'production' ? 'true' : 'false');
    if (on !== 'true') return;
    this.timer = setInterval(() => void this.tick(), 60 * 60 * 1000);
    this.timer.unref?.();
    this.fillTimer = setInterval(() => void this.fill(), FILL_EVERY_MIN * 60 * 1000);
    this.fillTimer.unref?.();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); if (this.fillTimer) clearInterval(this.fillTimer); }

  /** rt739: files came in → the days that were waiting for them are made. One query when nothing came. */
  private async fill() {
    if (this.filling || this.running) return;
    this.filling = true;
    const at = new Date();
    try {
      const r = await this.drafts.fillFromLibrary(this.lookedAt, this.later, at);
      this.lookedAt = at; this.later = r.later;
      if (r.made) this.logger.log(`Library fill: ${r.made} waiting posts made from new files.`);
    } catch (e) { this.logger.warn(`Library fill: ${(e as Error).message}`); }
    // rt764: then the waiting drafts of words only are given real pictures from the free libraries
    try { const n = await this.drafts.fillFromFree(at); if (n) this.logger.log(`Free pictures: ${n} waiting posts made.`); }
    catch (e) { this.logger.warn(`Free pictures: ${(e as Error).message}`); }
    // rt745: posts given up on (the media host was full) get one more go, before anything is drawn for looks
    try { const n = await this.drafts.retrySkipped(at); if (n) this.logger.log(`Design retry: ${n} posts queued again.`); }
    catch (e) { this.logger.warn(`Design retry: ${(e as Error).message}`); }
    // rt743: then a few of the machine's own waiting drafts are drawn again in the hand-made sheets
    try { const n = await this.drafts.restyleWaiting(at); if (n) this.logger.log(`Hand-made sheets: ${n} waiting drafts sent to be drawn again.`); }
    catch (e) { this.logger.warn(`Hand-made sheets: ${(e as Error).message}`); }
    finally { this.filling = false; }
  }

  private async tick() {
    if (this.running || new Date().getUTCHours() !== 2) return;
    this.running = true;
    // rt739: never two hands on one day — a fill under way is let finish first
    for (let i = 0; this.filling && i < 120; i += 1) await new Promise((r) => setTimeout(r, 5000));
    try { const n = await this.drafts.sweep(); if (n) this.logger.log(`Plan drafts: ${n} posts drafted.`); }
    catch (e) { this.logger.warn(`Plan draft sweep: ${(e as Error).message}`); }
    finally { this.running = false; }
  }
}
