import { Module } from '@nestjs/common';
import { BookingsModule } from '../bookings/bookings.module';
import { CampaignsModule } from '../campaigns/campaigns.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ReferralModule } from '../referral/referral.module';
import { SettingsModule } from '../settings/settings.module';
import { ClientAppAdminController, CustomerAccountController, CustomerWalletAdminController, UpsellAdminController } from './customer-account.controller';
import { CustomerAccountService } from './customer-account.service';

/** rt432 — "Tài khoản của tôi": a salon client's own appointments, points, wallet and invite link. */
@Module({
  imports: [BookingsModule, CampaignsModule, NotificationsModule, ReferralModule, SettingsModule],
  controllers: [CustomerAccountController, UpsellAdminController, ClientAppAdminController, CustomerWalletAdminController],
  providers: [CustomerAccountService],
})
export class CustomerAccountModule {}
