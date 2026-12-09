import { Body, Controller, ForbiddenException, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { User, Workspace } from '@docmost/db/types/entity.types';
import { AuthUser } from '../../../common/decorators/auth-user.decorator';
import { AuthWorkspace } from '../../../common/decorators/auth-workspace.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import WorkspaceAbilityFactory from '../../casl/abilities/workspace-ability.factory';
import { WorkspaceCaslAction, WorkspaceCaslSubject } from '../../casl/interfaces/workspace-ability.type';
import { SharedTemplatesService } from './shared-templates.service';
import { CreateFromSharedTemplateDto, PublishSharedTemplateDto, SharedTemplateIdDto } from './shared-templates.dto';

@UseGuards(JwtAuthGuard)
@Controller('selfdc-templates')
export class SharedTemplatesController {
  constructor(
    private readonly templates: SharedTemplatesService,
    private readonly workspaceAbility: WorkspaceAbilityFactory,
  ) {}

  @Post('publish')
  publish(
    @Body() dto: PublishSharedTemplateDto,
    @AuthUser() user: User,
    @AuthWorkspace() workspace: Workspace,
  ) {
    this.requireManage(user, workspace);
    return this.templates.publish(user, dto.pageId);
  }

  @HttpCode(HttpStatus.OK)
  @Post('list')
  list(@AuthUser() user: User) {
    return this.templates.list(user);
  }

  @Post('create-page')
  createPage(@Body() dto: CreateFromSharedTemplateDto, @AuthUser() user: User) {
    return this.templates.createPage(user, dto);
  }

  @HttpCode(HttpStatus.OK)
  @Post('remove')
  async remove(
    @Body() dto: SharedTemplateIdDto,
    @AuthUser() user: User,
    @AuthWorkspace() workspace: Workspace,
  ) {
    this.requireManage(user, workspace);
    await this.templates.remove(user, dto.templateId);
  }

  private requireManage(user: User, workspace: Workspace) {
    const ability = this.workspaceAbility.createForUser(user, workspace);
    if (ability.cannot(WorkspaceCaslAction.Manage, WorkspaceCaslSubject.Settings)) {
      throw new ForbiddenException();
    }
  }
}
