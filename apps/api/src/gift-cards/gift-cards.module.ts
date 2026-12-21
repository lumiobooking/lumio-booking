import { Module } from '@nestjs/common';
import { GiftCardsController, PublicGiftController } from './gift-cards.controller';
import { GiftCardsService } from './gift-cards.service';
import { SettingsModule } from '../settings/settings.module';
import { PaymentsHubModule } from '../payments-hub/payments-hub.module';

@Module({
  imports: [SettingsModule, PaymentsHubModule], // currency for the sale's revenue mirror
  controllers: [GiftCardsController, PublicGiftController],
  providers: [GiftCardsService],
  exports: [GiftCardsService], // PosService uses it to redeem at checkout
})
export class GiftCardsModule {}
