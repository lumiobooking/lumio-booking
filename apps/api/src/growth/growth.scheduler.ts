import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { GrowthService } from './growth.service';
import { VisibilityService } from './visibility.service';

/**
 * rt430: once an hour, recount the young days of every active salon's growth
 * book, so it opens instantly and the last few days pick up late changes
 * (a no-show marked the next morning, a ticket closed after midnight).
 * GROWTH_BOOK_SWEEP=false turns it off.
 */
@Injectable()
export class GrowthScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(GrowthScheduler.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  constructor(private readonly growth: GrowthService, private readonly vis: VisibilityService) {}

  onModuleInit() {
    const on = process.env.GROWTH_BOOK_SWEEP ?? (process.env.NODE_ENV === 'production' ? 'true' : 'false');
    if (on !== 'true') return;
    setTimeout(() => void this.tick(), 6 * 60 * 1000).unref?.();
    // rt506: the plan follows a new route right after a deploy, not the next morning.
    if (process.env.AUTO_PLAN_SWEEP !== 'false') {
      setTimeout(() => void this.growth.autoPlanSweep().then((n) => { if (n) this.logger.log(`Auto plan (start): ${n} salon-months updated.`); }).catch((e) => this.logger.warn(`Auto plan (start): ${(e as Error).message}`)), 9 * 60 * 1000).unref?.();
    }
    this.timer = setInterval(() => void this.tick(), 60 * 60 * 1000);
    this.timer.unref?.();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  private async tick() {
    if (this.running) return;
    this.running = true;
    try {
    try { const n = await this.growth.sweep(); this.logger.log(`Growth book: ${n} salons counted.`); }
    catch (e) { this.logger.warn(`Growth book sweep: ${(e as Error).message}`); }
    // rt501: the month plan writes itself into every active marketing salon's empty days — once a day.
    if (process.env.AUTO_PLAN_SWEEP !== 'false' && new Date().getUTCHours() === 1) {
      try { const n = await this.growth.autoPlanSweep(); if (n) this.logger.log(`Auto plan: ${n} salon-months filled.`); }
      catch (e) { this.logger.warn(`Auto plan sweep: ${(e as Error).message}`); }
    }
    // rt447: once a month per salon, a few salons an hour (each is ~32 paid calls).
    if (process.env.VISIBILITY_SWEEP !== 'false') {
      try { const n = await this.vis.sweep(4); if (n) this.logger.log(`Visibility: ${n} salons measured.`); }
      catch (e) { this.logger.warn(`Visibility sweep: ${(e as Error).message}`); }
    }
    }
    finally { this.running = false; }
  }
}
