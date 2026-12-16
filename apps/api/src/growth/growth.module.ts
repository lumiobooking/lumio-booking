import { Module } from '@nestjs/common';
import { GrowthController } from './growth.controller';
import { GrowthScheduler } from './growth.scheduler';
import { GrowthService } from './growth.service';

/** rt430 — Sổ tăng trưởng: per-salon daily counts from Lumio's own records. */
@Module({
  controllers: [GrowthController],
  providers: [GrowthService, GrowthScheduler],
  exports: [GrowthService],
})
export class GrowthModule {}
