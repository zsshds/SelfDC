import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { PaginationOptions } from '@docmost/db/pagination/pagination-options';
import { User } from '@docmost/db/types/entity.types';
import { AuthUser } from '../../common/decorators/auth-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PagePermissionService } from './services/page-permission.service';
import {
  AddPagePermissionDto,
  PageIdDto,
  RemovePagePermissionDto,
  UpdatePagePermissionRoleDto,
} from './dto/page-permission.dto';

@UseGuards(JwtAuthGuard)
@Controller('pages')
export class PagePermissionController {
  constructor(
    private readonly pagePermissionService: PagePermissionService,
  ) {}

  @HttpCode(HttpStatus.OK)
  @Post('restrict')
  async restrictPage(@Body() dto: PageIdDto, @AuthUser() user: User) {
    await this.pagePermissionService.restrictPage(
      dto.pageId,
      user,
      user.workspaceId,
    );
  }

  @HttpCode(HttpStatus.OK)
  @Post('remove-restriction')
  async removePageRestriction(
    @Body() dto: PageIdDto,
    @AuthUser() user: User,
  ) {
    await this.pagePermissionService.removePageRestriction(dto.pageId, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('add-permission')
  async addPagePermission(
    @Body() dto: AddPagePermissionDto,
    @AuthUser() user: User,
  ) {
    validateMemberIds(dto);

    await this.pagePermissionService.addPagePermissions(
      dto,
      user,
      user.workspaceId,
    );
  }

  @HttpCode(HttpStatus.OK)
  @Post('remove-permission')
  async removePagePermission(
    @Body() dto: RemovePagePermissionDto,
    @AuthUser() user: User,
  ) {
    validateMemberIds(dto);

    await this.pagePermissionService.removePagePermissions(dto, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('update-permission')
  async updatePagePermissionRole(
    @Body() dto: UpdatePagePermissionRoleDto,
    @AuthUser() user: User,
  ) {
    if (!dto.userId && !dto.groupId) {
      throw new BadRequestException('userId or groupId is required');
    }

    await this.pagePermissionService.updatePagePermissionRole(dto, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('permissions')
  async getPagePermissions(
    @Body() dto: PageIdDto,
    @Body() pagination: PaginationOptions,
    @AuthUser() user: User,
  ) {
    return this.pagePermissionService.getPagePermissions(
      dto.pageId,
      user,
      pagination,
    );
  }

  @HttpCode(HttpStatus.OK)
  @Post('permission-info')
  async getPageRestrictionInfo(
    @Body() dto: PageIdDto,
    @AuthUser() user: User,
  ) {
    return this.pagePermissionService.getPageRestrictionInfo(dto.pageId, user);
  }
}

function validateMemberIds(dto: { userIds?: string[]; groupIds?: string[] }) {
  if (
    (!dto.userIds || dto.userIds.length === 0) &&
    (!dto.groupIds || dto.groupIds.length === 0)
  ) {
    throw new BadRequestException('userIds or groupIds is required');
  }
}
