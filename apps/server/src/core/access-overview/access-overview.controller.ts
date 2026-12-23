import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { PaginationOptions } from '@docmost/db/pagination/pagination-options';
import { User, Workspace } from '@docmost/db/types/entity.types';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuthUser } from '../../common/decorators/auth-user.decorator';
import { AuthWorkspace } from '../../common/decorators/auth-workspace.decorator';
import { AccessOverviewService } from './access-overview.service';
import { GroupAccessDto, UserAccessDto } from './dto/access-overview.dto';

@UseGuards(JwtAuthGuard)
@Controller('users/access')
export class UserAccessController {
  constructor(private readonly accessOverviewService: AccessOverviewService) {}

  @HttpCode(HttpStatus.OK)
  @Post('summary')
  async getSummary(
    @Body() dto: UserAccessDto,
    @AuthUser() user: User,
    @AuthWorkspace() workspace: Workspace,
  ) {
    return this.accessOverviewService.getMemberSummary(
      user,
      workspace,
      dto.userId,
    );
  }

  @HttpCode(HttpStatus.OK)
  @Post('spaces')
  async getSpaces(
    @Body() dto: UserAccessDto,
    @Body() pagination: PaginationOptions,
    @AuthUser() user: User,
    @AuthWorkspace() workspace: Workspace,
  ) {
    return this.accessOverviewService.getMemberSpaces(
      user,
      workspace,
      dto.userId,
      pagination,
    );
  }

  @HttpCode(HttpStatus.OK)
  @Post('groups')
  async getGroups(
    @Body() dto: UserAccessDto,
    @Body() pagination: PaginationOptions,
    @AuthUser() user: User,
    @AuthWorkspace() workspace: Workspace,
  ) {
    return this.accessOverviewService.getMemberGroups(
      user,
      workspace,
      dto.userId,
      pagination,
    );
  }
}

@UseGuards(JwtAuthGuard)
@Controller('groups/access')
export class GroupAccessController {
  constructor(private readonly accessOverviewService: AccessOverviewService) {}

  @HttpCode(HttpStatus.OK)
  @Post('summary')
  async getSummary(
    @Body() dto: GroupAccessDto,
    @AuthUser() user: User,
    @AuthWorkspace() workspace: Workspace,
  ) {
    return this.accessOverviewService.getGroupSummary(
      user,
      workspace,
      dto.groupId,
    );
  }

  @HttpCode(HttpStatus.OK)
  @Post('spaces')
  async getSpaces(
    @Body() dto: GroupAccessDto,
    @Body() pagination: PaginationOptions,
    @AuthUser() user: User,
    @AuthWorkspace() workspace: Workspace,
  ) {
    return this.accessOverviewService.getGroupSpaces(
      user,
      workspace,
      dto.groupId,
      pagination,
    );
  }
}
