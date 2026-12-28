import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { WaitlistService } from './waitlist.service';

/**
 * rt727: every 5 minutes, times cancelled since the last look are offered to
 * the waiting list — only in the salons that switched it on. Same switch as
 * the reminders (REMINDERS_ENABLED), so a staging box writes to nobody.
 */
@Injectable()
export class WaitlistScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Waitlist');
  private timer: NodeJS.Timeout | null = null;
  private busy = false;
  constructor(private readonly waitlist: WaitlistService) {}

  onModuleInit() {
    if ((process.env.REMINDERS_ENABLED ?? (process.env.NODE_ENV === 'production' ? 'true' : 'false')) !== 'true') return;
    this.timer = setInterval(() => void this.tick(), 5 * 60_000); this.timer.unref?.();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  async tick() {
    if (this.busy) return; this.busy = true;
    try { const n = await this.waitlist.offerFreedTimes(); if (n) this.logger.log(`Told ${n} waiting client(s) about a freed time.`); }
    catch (e) { this.logger.warn(`Waitlist tick failed: ${(e as Error).message}`); }
    finally { this.busy = false; }
  }
}
