import { Global, Module } from '@nestjs/common';
import { PushModule } from '../push/push.module';
import { AiOfficeController } from './ai-office.controller';
import { AiOfficeService } from './ai-office.service';
import { AiAutonomyService } from './ai-autonomy.service';
import { AiOfficeScheduler } from './ai-office.scheduler';
import { AdsPlanService } from './ads-plan.service';
import { AdsGuardScheduler, AdsPlanController } from './ads-plan.controller';

/**
 * The AI office (rt329, unannounced) — see ai-office.service.ts. Global so the
 * modules that act in public (posts, review replies) can ask AiAutonomyService
 * without importing this one.
 */
@Global()
@Module({
  imports: [PushModule],
  controllers: [AiOfficeController, AdsPlanController],
  providers: [AiOfficeService, AiAutonomyService, AiOfficeScheduler, AdsPlanService, AdsGuardScheduler],
  exports: [AiOfficeService, AiAutonomyService],
})
export class AiOfficeModule {}
