import { Module } from '@nestjs/common';
import { UploadsModule } from '../uploads/uploads.module';
import { BookingsModule } from '../bookings/bookings.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { DesignsController, PublicDesignsController } from './designs.controller';
import { DesignsService } from './designs.service';

@Module({
  imports: [UploadsModule, BookingsModule, NotificationsModule],
  controllers: [PublicDesignsController, DesignsController],
  providers: [DesignsService],
  exports: [DesignsService],
})
export class DesignsModule {}
