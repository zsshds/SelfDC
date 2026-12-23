import { Injectable } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { AuditRepo } from '@docmost/db/repos/audit/audit.repo';
import { AuditQueryDto } from './dto/audit.dto';
import { DEFAULT_AUDIT_RETENTION_DAYS } from '../../common/helpers/constants';

type AuditResourceInfo = {
  id: string;
  name: string | null;
  slug?: string | null;
  slugId?: string | null;
  email?: string | null;
};

@Injectable()
export class AuditService {
  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly auditRepo: AuditRepo,
  ) {}

  async getLogs(workspaceId: string, dto: AuditQueryDto) {
    const result = await this.auditRepo.findLogs(workspaceId, {
      event: dto.event,
      resourceType: dto.resourceType,
      actorId: dto.actorId,
      spaceId: dto.spaceId,
      startDate: dto.startDate,
      endDate: dto.endDate,
      pagination: dto,
    });

    const items = await this.resolveReferences(result.items);

    return {
      items,
      meta: result.meta,
    };
  }

  async getRetention(workspaceId: string): Promise<{ retentionDays: number }> {
    const workspace = await this.db
      .selectFrom('workspaces')
      .select(['auditRetentionDays'])
      .where('id', '=', workspaceId)
      .executeTakeFirst();

    return {
      retentionDays:
        workspace?.auditRetentionDays ?? DEFAULT_AUDIT_RETENTION_DAYS,
    };
  }

  async updateRetention(
    workspaceId: string,
    retentionDays: number,
  ): Promise<{ retentionDays: number }> {
    await this.db
      .updateTable('workspaces')
      .set({ auditRetentionDays: retentionDays })
      .where('id', '=', workspaceId)
      .execute();

    return { retentionDays };
  }

  private async resolveReferences(rows: any[]) {
    if (rows.length === 0) return [];

    const actorIds = unique(rows.map((row) => row.actorId));
    const pageIds = unique(
      rows
        .filter((row) => row.resourceType === 'page')
        .map((row) => row.resourceId),
    );
    const spaceIds = unique(
      rows
        .filter(
          (row) =>
            row.resourceType === 'space' ||
            row.resourceType === 'space_member',
        )
        .map((row) => row.resourceId),
    );
    const groupIds = unique(
      rows
        .filter((row) => row.resourceType === 'group')
        .map((row) => row.resourceId),
    );
    const announcementIds = unique(
      rows
        .filter((row) => row.resourceType === 'announcement')
        .map((row) => row.resourceId),
    );
    const templateIds = unique(
      rows
        .filter((row) => row.resourceType === 'template')
        .map((row) => row.resourceId),
    );
    const apiKeyIds = unique(
      rows
        .filter((row) => row.resourceType === 'api_key')
        .map((row) => row.resourceId),
    );
    const userIds = unique(
      rows
        .filter((row) => row.resourceType === 'user')
        .map((row) => row.resourceId),
    );
    const contextPageIds = unique(
      rows.map((row) => row.metadata?.pageId).filter(Boolean),
    );

    const [
      actors,
      pages,
      spaces,
      groups,
      announcements,
      templates,
      apiKeys,
      users,
      contextPages,
    ] = await Promise.all([
      this.auditRepo.findUsersByIds(actorIds),
      this.auditRepo.findPagesByIds(pageIds),
      this.auditRepo.findSpacesByIds(spaceIds),
      this.auditRepo.findGroupsByIds(groupIds),
      this.auditRepo.findAnnouncementsByIds(announcementIds),
      this.auditRepo.findTemplatesByIds(templateIds),
      this.auditRepo.findApiKeysByIds(apiKeyIds),
      this.auditRepo.findUsersByIds(userIds),
      this.auditRepo.findPagesByIds(unique(contextPageIds)),
    ]);

    const actorMap = toMap(actors, (row) => ({
      id: row.id,
      name: row.name,
      email: row.email,
      avatarUrl: row.avatarUrl,
    }));
    const pageMap = toMap(pages, (row) => ({
      id: row.id,
      name: row.title,
      slugId: row.slugId,
    }));
    const spaceMap = toMap(spaces, (row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
    }));
    const groupMap = toMap(groups, (row) => ({
      id: row.id,
      name: row.name,
    }));
    const announcementMap = toMap(announcements, (row) => ({
      id: row.id,
      name: row.title,
    }));
    const templateMap = toMap(templates, (row) => ({
      id: row.id,
      name: row.title,
    }));
    const apiKeyMap = toMap(apiKeys, (row) => ({
      id: row.id,
      name: row.name,
    }));
    const userMap = toMap(users, (row) => ({
      id: row.id,
      name: row.name,
      email: row.email,
    }));
    const contextPageMap = toMap(contextPages, (row) => ({
      id: row.id,
      name: row.title,
    }));

    const resourceMapFor = (resourceType: string) => {
      switch (resourceType) {
        case 'page':
          return pageMap;
        case 'space':
        case 'space_member':
          return spaceMap;
        case 'group':
          return groupMap;
        case 'announcement':
          return announcementMap;
        case 'template':
          return templateMap;
        case 'api_key':
          return apiKeyMap;
        case 'user':
          return userMap;
        default:
          return new Map<string, AuditResourceInfo>();
      }
    };

    return rows.map((row) => {
      const resource = row.resourceId
        ? resourceMapFor(row.resourceType).get(row.resourceId) ?? null
        : null;
      const contextPageId = row.metadata?.pageId;
      const contextPage =
        (contextPageId && contextPageMap.get(contextPageId)) || null;

      return {
        ...row,
        actor: row.actorId ? actorMap.get(row.actorId) ?? null : null,
        resource,
        contextPage,
      };
    });
  }
}

function unique(values: (string | null | undefined)[]): string[] {
  return [...new Set(values.filter((value): value is string => !!value))];
}

function toMap<T extends { id: string }, V>(
  rows: T[],
  mapper: (row: T) => V,
): Map<string, V> {
  const map = new Map<string, V>();
  for (const row of rows) {
    map.set(row.id, mapper(row));
  }
  return map;
}
