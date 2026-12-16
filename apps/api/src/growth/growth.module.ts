import { Module } from '@nestjs/common';
import { GoogleReviewsModule } from '../google-reviews/google-reviews.module';
import { VisibilityService } from './visibility.service';
import { GrowthController } from './growth.controller';
import { GrowthScheduler } from './growth.scheduler';
import { GrowthService } from './growth.service';

/** rt430 — Sổ tăng trưởng: per-salon daily counts from Lumio's own records. */
@Module({
  imports: [GoogleReviewsModule],
  controllers: [GrowthController],
  providers: [GrowthService, GrowthScheduler, VisibilityService],
  exports: [GrowthService, VisibilityService],
})
export class GrowthModule {}
