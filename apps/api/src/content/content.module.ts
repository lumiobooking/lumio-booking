import { ReferralModule } from '../referral/referral.module';
import { CampaignsModule } from '../campaigns/campaigns.module';
import { GiftCardsModule } from '../gift-cards/gift-cards.module';
import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { UploadsModule } from '../uploads/uploads.module';
import { GoogleReviewsModule } from '../google-reviews/google-reviews.module';
import { TikTokModule } from '../tiktok/tiktok.module';
import { ContentService } from './content.service';
import { ContentAdminService } from './content-admin.service';
import { ContentChatService } from './content-chat.service';
import { PostReviewService } from './post-review.service';
import { PublicReviewController } from './public-review.controller';
import { PlanPinGuard } from './plan-pin.guard';
import { IgDirectModule } from '../instagram/ig-direct.module';
import { SocialPublishService } from './social-publish.service';
import { MEDIA_STORE } from './media-store';
import { UploadsService } from '../uploads/uploads.service';
import { ContentController, ContentAdminController } from './content.controller';
import { ContentScheduler } from './content.scheduler';
import { TrendFeedService } from './trends/trend-feed.service';
import { TrendPicksService } from './trends/trend-picks.service';
import { AdsProposalService } from './ads-proposal.service';
import { ClientProgramsService } from './client-programs.service';
import { ProgramPlaysService } from './program-plays.service';
import { PinterestConnectService } from './trends/pinterest-connect.service';
import { PinterestController } from './trends/pinterest.controller';
import { SuggestionsService } from './suggestions.service';
import { PlacesService } from './places.service';
import { RecipeLearnService } from './recipe-learn.service';
import { AutopilotService } from './autopilot.service';
import { PhotoDropService } from './photo-drop.service';
import { PhotoDropController, PhotoDropPublicController } from './photo-drop.controller';
import { BookButtonsService } from './book-buttons.service';
import { AiAnswersService } from './ai-answers.service';
import { AiAnswersController } from './ai-answers.controller';
import { SiteArticlesService } from './site-articles.service';
import { GoogleSetupService } from './google-setup.service';
import { SiteArticlesController, SiteArticlesPluginController } from './site-articles.controller';
import { SeoReportService } from './seo-report.service';
import { ClientEvalService } from './client-eval.service';
import { FeedbackModule } from '../feedback/feedback.module';
import { GrowthModule } from '../growth/growth.module';
import { ClientEvalController, ClientEvalLinkController } from './client-eval.controller';
import { SeoReportController, SeoReportPublicController } from './seo-report.controller';
import { ApiKeyGuard } from '../common/guards/api-key.guard';
import { AutopilotScheduler } from './autopilot.scheduler';
import { AutopilotController } from './autopilot.controller';
import { AutopilotQaController } from './autopilot-qa.controller';
import { PushModule } from '../push/push.module';
import { MessengerModule } from '../messenger/messenger.module';

import { PlanDraftController } from './plan-draft.controller';
import { MediaInboxController } from './media-inbox.controller';
import { PublicMediaController } from './public-media.controller';
import { DirectUploadService } from './direct-upload.service';
import { MusicBytesController, MusicLibraryController } from './music-library.controller';
import { MusicLibraryService } from './music-library.service';
import { DesignTemplatesController, DesignTemplatesStationController } from './design-templates.controller';
import { DesignTemplatesService } from './design-templates.service';
import { PlanDraftService } from './plan-draft.service';
import { FreeMediaService } from './free-media.service';
import { SubjectLookService } from './subject-look.service';
import { PromoRunService } from './promo-run.service';
import { PromoRunController, PromoRunPublicController } from './promo-run.controller';
import { PlanDraftScheduler } from './plan-draft.scheduler';
import { ShopStartController, ShopStartListController } from './shop-start.controller';
import { ShopStartService } from './shop-start.service';
import { ProgramDeskController } from './program-desk.controller';
import { ProgramDeskService } from './program-desk.service';

@Module({
  // GoogleReviewsModule: the calendar posts to the Business Profile through
  // the same grant the reviews screen holds.
  imports: [SettingsModule, NotificationsModule, UploadsModule, GoogleReviewsModule, TikTokModule, IgDirectModule, PushModule, MessengerModule, GrowthModule, ReferralModule, CampaignsModule, GiftCardsModule, FeedbackModule],
  controllers: [ProgramDeskController, ShopStartController, ShopStartListController, PromoRunController, PromoRunPublicController, PlanDraftController, MediaInboxController, PublicMediaController, MusicLibraryController, MusicBytesController, DesignTemplatesController, DesignTemplatesStationController, PhotoDropController, PhotoDropPublicController, ContentController, ContentAdminController, PublicReviewController, PinterestController, AutopilotController, AutopilotQaController, AiAnswersController, SiteArticlesController, SiteArticlesPluginController, SeoReportController, SeoReportPublicController, ClientEvalController, ClientEvalLinkController],
  providers: [PlanPinGuard, 
    ContentService, ContentAdminService, ContentChatService, SocialPublishService, ContentScheduler, TrendFeedService, TrendPicksService, AdsProposalService, ProgramPlaysService, ClientProgramsService, PinterestConnectService, PostReviewService,
    SuggestionsService,
    // rt504: the plan's day panel makes the post.
    SubjectLookService, FreeMediaService, PlanDraftService, PromoRunService, PlanDraftScheduler, ShopStartService, ProgramDeskService, DesignTemplatesService, DirectUploadService,
    PlacesService,
    // rt357: the content autopilot (bin → read → judged → two weeks of posts).
    AutopilotService, MusicLibraryService, PhotoDropService, AutopilotScheduler, RecipeLearnService, BookButtonsService, AiAnswersService, SiteArticlesService, SeoReportService, GoogleSetupService, ClientEvalService, ApiKeyGuard,
    // The compiler checks here that UploadsService really satisfies the port,
    // so the two-line stub used in tests cannot drift away from the real thing.
    { provide: MEDIA_STORE, useExisting: UploadsService },
  ],
  exports: [ContentService],
})
export class ContentModule {}
