import { Injectable } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { executeWithCursorPagination } from '@docmost/db/pagination/cursor-pagination';
import { PaginationOptions } from '@docmost/db/pagination/pagination-options';

export type AuditQueryOptions = {
  event?: string;
  resourceType?: string;
  actorId?: string;
  spaceId?: string;
  startDate?: string;
  endDate?: string;
  pagination: PaginationOptions;
};

@Injectable()
export class AuditRepo {
  constructor(@InjectKysely() private readonly db: KyselyDB) {}

  async findLogs(workspaceId: string, options: AuditQueryOptions) {
    const { pagination } = options;

    let query = this.db
      .selectFrom('audit')
      .select([
        'audit.id',
        'audit.workspaceId',
        'audit.actorId',
        'audit.actorType',
        'audit.event',
        'audit.resourceType',
        'audit.resourceId',
        'audit.spaceId',
        'audit.changes',
        'audit.metadata',
        'audit.ipAddress',
        'audit.createdAt',
      ])
      .where('audit.workspaceId', '=', workspaceId);

    if (options.event) {
      query = query.where('audit.event', '=', options.event);
    }

    if (options.resourceType) {
      query = query.where('audit.resourceType', '=', options.resourceType);
    }

    if (options.actorId) {
      query = query.where('audit.actorId', '=', options.actorId);
    }

    if (options.spaceId) {
      query = query.where('audit.spaceId', '=', options.spaceId);
    }

    if (options.startDate) {
      query = query.where('audit.createdAt', '>=', new Date(options.startDate));
    }

    if (options.endDate) {
      query = query.where('audit.createdAt', '<=', new Date(options.endDate));
    }

    return executeWithCursorPagination(query, {
      perPage: pagination.limit,
      cursor: pagination.cursor,
      beforeCursor: pagination.beforeCursor,
      fields: [{ expression: 'audit.id', direction: 'desc' }],
      parseCursor: (cursor) => ({ id: cursor.id }),
    });
  }

  async findUsersByIds(userIds: string[]) {
    if (userIds.length === 0) return [];
    return this.db
      .selectFrom('users')
      .select(['id', 'name', 'email', 'avatarUrl'])
      .where('id', 'in', userIds)
      .execute();
  }

  async findPagesByIds(pageIds: string[]) {
    if (pageIds.length === 0) return [];
    return this.db
      .selectFrom('pages')
      .select(['id', 'title', 'slugId', 'spaceId'])
      .where('id', 'in', pageIds)
      .execute();
  }

  async findSpacesByIds(spaceIds: string[]) {
    if (spaceIds.length === 0) return [];
    return this.db
      .selectFrom('spaces')
      .select(['id', 'name', 'slug'])
      .where('id', 'in', spaceIds)
      .execute();
  }

  async findGroupsByIds(groupIds: string[]) {
    if (groupIds.length === 0) return [];
    return this.db
      .selectFrom('groups')
      .select(['id', 'name'])
      .where('id', 'in', groupIds)
      .execute();
  }

  async findAnnouncementsByIds(ids: string[]) {
    if (ids.length === 0) return [];
    return this.db
      .selectFrom('announcements')
      .select(['id', 'title'])
      .where('id', 'in', ids)
      .execute();
  }

  async findTemplatesByIds(ids: string[]) {
    if (ids.length === 0) return [];
    return this.db
      .selectFrom('templates')
      .select(['id', 'title'])
      .where('id', 'in', ids)
      .execute();
  }

  async findApiKeysByIds(ids: string[]) {
    if (ids.length === 0) return [];
    return this.db
      .selectFrom('apiKeys')
      .select(['id', 'name'])
      .where('id', 'in', ids)
      .execute();
  }
}
