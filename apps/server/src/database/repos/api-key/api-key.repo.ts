import { Injectable } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { jsonObjectFrom } from 'kysely/helpers/postgres';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { PaginationOptions } from '@docmost/db/pagination/pagination-options';
import { executeWithCursorPagination } from '@docmost/db/pagination/cursor-pagination';

export type InsertableApiKey = {
  name: string;
  creatorId: string;
  workspaceId: string;
  expiresAt: Date | null;
  scopes: string[];
};

@Injectable()
export class ApiKeyRepo {
  constructor(@InjectKysely() private readonly db: KyselyDB) {}

  async findById(apiKeyId: string) {
    return this.db
      .selectFrom('apiKeys')
      .selectAll()
      .where('id', '=', apiKeyId)
      .executeTakeFirst();
  }

  async findActiveById(apiKeyId: string) {
    return this.db
      .selectFrom('apiKeys')
      .selectAll()
      .where('id', '=', apiKeyId)
      .where('deletedAt', 'is', null)
      .executeTakeFirst();
  }

  async insert(apiKey: InsertableApiKey) {
    return this.db
      .insertInto('apiKeys')
      .values({
        name: apiKey.name,
        creatorId: apiKey.creatorId,
        workspaceId: apiKey.workspaceId,
        expiresAt: apiKey.expiresAt,
        scopes: apiKey.scopes as any,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
  }

  async updateName(apiKeyId: string, name: string) {
    return this.db
      .updateTable('apiKeys')
      .set({ name, updatedAt: new Date() })
      .where('id', '=', apiKeyId)
      .returningAll()
      .executeTakeFirst();
  }

  async softDelete(apiKeyId: string) {
    await this.db
      .updateTable('apiKeys')
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where('id', '=', apiKeyId)
      .execute();
  }

  async touchLastUsed(apiKeyId: string) {
    await this.db
      .updateTable('apiKeys')
      .set({ lastUsedAt: new Date() })
      .where('id', '=', apiKeyId)
      .execute();
  }

  async findList(
    workspaceId: string,
    creatorId: string | null,
    pagination: PaginationOptions,
  ) {
    let query = this.db
      .selectFrom('apiKeys')
      .selectAll('apiKeys')
      .select((eb) =>
        jsonObjectFrom(
          eb
            .selectFrom('users')
            .select(['id', 'name', 'email', 'avatarUrl'])
            .whereRef('users.id', '=', 'apiKeys.creatorId'),
        ).as('creator'),
      )
      .where('apiKeys.workspaceId', '=', workspaceId)
      .where('apiKeys.deletedAt', 'is', null);

    if (creatorId) {
      query = query.where('apiKeys.creatorId', '=', creatorId);
    }

    return executeWithCursorPagination(query, {
      perPage: pagination.limit,
      cursor: pagination.cursor,
      beforeCursor: pagination.beforeCursor,
      fields: [{ expression: 'apiKeys.id', direction: 'desc' }],
      parseCursor: (cursor) => ({ id: cursor.id }),
    });
  }
}
