import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from '../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { VoiceModule } from '../voice/voice.module';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import { StripeService } from './stripe.service';
import { PaypalService } from './paypal.service';
import { PlatformConfigService } from './platform-config.service';
import { CardOnFileService } from './card-on-file.service';
import { UsageGateService } from './usage-gate.service';
import { UsageGateController } from './usage-gate.controller';

@Module({
  imports: [ConfigModule, PrismaModule, AuditModule, VoiceModule],
  controllers: [BillingController, UsageGateController],
  providers: [BillingService, StripeService, PaypalService, PlatformConfigService, CardOnFileService, UsageGateService],
  exports: [BillingService, StripeService, PaypalService, PlatformConfigService, CardOnFileService, UsageGateService],
})
export class BillingModule {}
