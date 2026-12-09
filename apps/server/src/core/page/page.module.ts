import { Module } from '@nestjs/common';
import { PageService } from './services/page.service';
import { PageController } from './page.controller';
import { PageHistoryService } from './services/page-history.service';
import { TrashCleanupService } from './services/trash-cleanup.service';
import { BacklinkService } from './services/backlink.service';
import { StorageModule } from '../../integrations/storage/storage.module';
import { CollaborationModule } from '../../collaboration/collaboration.module';
import { WatcherModule } from '../watcher/watcher.module';
import { TransclusionModule } from './transclusion/transclusion.module';
import { LabelModule } from '../label/label.module';
import { ShareModule } from '../share/share.module';
import { UnsplashModule } from '../../integrations/unsplash/unsplash.module';
import { PageVerificationInvalidationModule } from './verification/page-verification-invalidation.module';
import { SpaceModule } from '../space/space.module';
import { SharedTemplatesController } from './shared-templates/shared-templates.controller';
import { SharedTemplatesService } from './shared-templates/shared-templates.service';
import { SharedPageCopyService } from './shared-templates/shared-page-copy.service';

@Module({
  controllers: [PageController, SharedTemplatesController],
  providers: [
    PageService,
    SharedTemplatesService,
    SharedPageCopyService,
    PageHistoryService,
    TrashCleanupService,
    BacklinkService,
  ],
  exports: [PageService, PageHistoryService],
  imports: [
    StorageModule,
    CollaborationModule,
    WatcherModule,
    TransclusionModule,
    LabelModule,
    ShareModule,
    UnsplashModule,
    PageVerificationInvalidationModule,
    SpaceModule,
  ],
})
export class PageModule {}
