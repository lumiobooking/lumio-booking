import { Module } from '@nestjs/common';
import { AiOfficeController } from './ai-office.controller';
import { AiOfficeService } from './ai-office.service';

/** The AI office (rt329, unannounced) — see ai-office.service.ts. */
@Module({
  controllers: [AiOfficeController],
  providers: [AiOfficeService],
  exports: [AiOfficeService],
})
export class AiOfficeModule {}
