import { Module } from '@nestjs/common';
import { GoogleReviewsModule } from '../google-reviews/google-reviews.module';
import { BillingModule } from '../billing/billing.module';
import { VisibilityKeysController } from './visibility-keys.controller';
import { VisibilityService } from './visibility.service';
import { GrowthController } from './growth.controller';
import { GrowthScheduler } from './growth.scheduler';
import { GrowthService } from './growth.service';
import { PushModule } from '../push/push.module';
import { ApprovalWatchService } from './approval-watch.service';
import { MyDayController, TodayBoardController } from './today-board.controller';
import { TodayBoardService } from './today-board.service';

/** rt430 — Sổ tăng trưởng: per-salon daily counts from Lumio's own records. */
@Module({
  imports: [GoogleReviewsModule, BillingModule, PushModule],
  controllers: [TodayBoardController, MyDayController, GrowthController, VisibilityKeysController],
  providers: [GrowthService, GrowthScheduler, VisibilityService, TodayBoardService, ApprovalWatchService],
  exports: [GrowthService, VisibilityService],
})
export class GrowthModule {}
