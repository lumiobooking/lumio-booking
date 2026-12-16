import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { GrowthService } from './growth.service';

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
  constructor(private readonly growth: GrowthService) {}

  onModuleInit() {
    const on = process.env.GROWTH_BOOK_SWEEP ?? (process.env.NODE_ENV === 'production' ? 'true' : 'false');
    if (on !== 'true') return;
    setTimeout(() => void this.tick(), 6 * 60 * 1000).unref?.();
    this.timer = setInterval(() => void this.tick(), 60 * 60 * 1000);
    this.timer.unref?.();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  private async tick() {
    if (this.running) return;
    this.running = true;
    try { const n = await this.growth.sweep(); this.logger.log(`Growth book: ${n} salons counted.`); }
    catch (e) { this.logger.warn(`Growth book sweep: ${(e as Error).message}`); }
    finally { this.running = false; }
  }
}
