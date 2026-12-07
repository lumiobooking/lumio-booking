import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { AiVideoService } from './av.service';

/**
 * Keeps AI Video jobs moving without a browser open (rt339): every 30
 * seconds, pick up to three videos that are "processing" with no live lock —
 * speech-to-text still running at AssemblyAI, or a pass cut short by a deploy
 * — and run one more step. Each step re-reads the project's own tenant.
 * HOUSEKEEPING_ENABLED=false turns it off.
 */
@Injectable()
export class AiVideoScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('AiVideoTick');
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(private readonly svc: AiVideoService) {}

  onModuleInit() {
    const enabled = process.env.HOUSEKEEPING_ENABLED ?? (process.env.NODE_ENV === 'production' ? 'true' : 'false');
    if (enabled !== 'true') return;
    this.timer = setInterval(() => void this.tick(), 30_000);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      await this.svc.recoverStuck(3);
      // rt340: approved videos teach Ngọc this salon's taste
      await this.svc.learnFromApproved(2);
    } catch (e) {
      this.logger.warn(`tick failed: ${e instanceof Error ? e.message : e}`);
    } finally {
      this.running = false;
    }
  }
}
