import { Module } from '@nestjs/common';
import { TemplateController } from './template.controller';
import { TemplateService } from './services/template.service';
import { TemplateAccessService } from './services/template-access.service';
import { AttachmentModule } from '../attachment/attachment.module';
import { PageModule } from '../page/page.module';
import { TransclusionModule } from '../page/transclusion/transclusion.module';

@Module({
  imports: [AttachmentModule, PageModule, TransclusionModule],
  controllers: [TemplateController],
  providers: [TemplateService, TemplateAccessService],
  exports: [TemplateService, TemplateAccessService],
})
export class TemplateModule {}
