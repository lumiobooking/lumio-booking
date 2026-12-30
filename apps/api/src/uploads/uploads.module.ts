import { Module } from '@nestjs/common';
import { UploadsController } from './uploads.controller';
import { UploadsService } from './uploads.service';
import { GoogleDriveService } from './google-drive.service';
import { GoogleDriveController } from './google-drive.controller';
import { MediaGuardService } from './media-guard.service';
import { StoreSweepService } from './store-sweep.service';
import { StoreMoveService } from './store-move.service';
import { StoreNamesService } from './store-names.service';
import { BillingModule } from '../billing/billing.module';

@Module({
  imports: [BillingModule], // PlatformConfigService lives here
  controllers: [UploadsController, GoogleDriveController],
  providers: [UploadsService, GoogleDriveService, MediaGuardService, StoreSweepService, StoreMoveService, StoreNamesService],
  // ContentModule's publisher deletes the files it uploaded once the posts have
  // been live long enough; that needs the same FTP config this service holds.
  exports: [UploadsService, GoogleDriveService, MediaGuardService],
})
export class UploadsModule {}
