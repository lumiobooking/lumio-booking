import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { SettingsModule } from '../settings/settings.module';
import { RolloutController, RolloutPublicController } from './rollout.controller';
import { RolloutService } from './rollout.service';

@Module({ imports: [NotificationsModule, SettingsModule], controllers: [RolloutController, RolloutPublicController], providers: [RolloutService] })
export class RolloutModule {}
