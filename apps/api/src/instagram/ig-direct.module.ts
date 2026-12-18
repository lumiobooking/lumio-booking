import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module';
import { OAuthGate } from '../common/oauth-gate.service';
import { IgAppKeysController, IgDirectController, IgDirectOAuthController } from './ig-direct.controller';
import { IgDirectService } from './ig-direct.service';

/** rt500 — Instagram without a Facebook Page (Instagram API with Instagram Login). */
@Module({
  imports: [BillingModule],
  controllers: [IgDirectController, IgDirectOAuthController, IgAppKeysController],
  providers: [IgDirectService, OAuthGate],
  exports: [IgDirectService],
})
export class IgDirectModule {}
