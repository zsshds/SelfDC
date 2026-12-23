import { Module } from '@nestjs/common';
import { TokenModule } from '../auth/token.module';
import { ApiKeyModule } from '../api-key/api-key.module';
import { PageModule } from '../page/page.module';
import { SpaceModule } from '../space/space.module';
import { SearchModule } from '../search/search.module';
import { CommentModule } from '../comment/comment.module';
import { TemplateModule } from '../template/template.module';
import { McpController } from './mcp.controller';
import { McpAuthService } from './mcp-auth.service';
import { McpToolsService } from './mcp-tools.service';

@Module({
  imports: [
    TokenModule,
    ApiKeyModule,
    PageModule,
    SpaceModule,
    SearchModule,
    CommentModule,
    TemplateModule,
  ],
  controllers: [McpController],
  providers: [McpAuthService, McpToolsService],
})
export class McpModule {}
