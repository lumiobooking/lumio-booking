import { Module } from '@nestjs/common';
import { WaitlistController } from './waitlist.controller';
import { WaitlistScheduler } from './waitlist.scheduler';
import { WaitlistService } from './waitlist.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { SettingsModule } from '../settings/settings.module';

@Module({
  imports: [NotificationsModule, SettingsModule],
  controllers: [WaitlistController],
  providers: [WaitlistService, WaitlistScheduler],
})
export class WaitlistModule {}
