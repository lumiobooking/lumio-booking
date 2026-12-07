import { Module } from '@nestjs/common';
import { UploadsModule } from '../uploads/uploads.module';
import { AiVideoController, AiVideoFileController } from './av.controller';
import { AiVideoService } from './av.service';
import { AiVideoScheduler } from './av.scheduler';

/** AI Video (rt339) — Ngọc's video desk. See av.service.ts. */
@Module({
  imports: [UploadsModule],
  controllers: [AiVideoController, AiVideoFileController],
  providers: [AiVideoService, AiVideoScheduler],
})
export class AiVideoModule {}
