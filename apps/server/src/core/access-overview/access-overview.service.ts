import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { PaginationOptions } from '@docmost/db/pagination/pagination-options';
import { executeWithCursorPagination } from '@docmost/db/pagination/cursor-pagination';
import { UserRepo } from '@docmost/db/repos/user/user.repo';
import { GroupRepo } from '@docmost/db/repos/group/group.repo';
import { User, Workspace } from '@docmost/db/types/entity.types';
import WorkspaceAbilityFactory from '../casl/abilities/workspace-ability.factory';
import {
  WorkspaceCaslAction,
  WorkspaceCaslSubject,
} from '../casl/interfaces/workspace-ability.type';

const SPACE_ROLE_WEIGHT: Record<string, number> = {
  reader: 1,
  writer: 2,
  admin: 3,
};

@Injectable()
export class AccessOverviewService {
  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly userRepo: UserRepo,
    private readonly groupRepo: GroupRepo,
    private readonly workspaceAbility: WorkspaceAbilityFactory,
  ) {}

  async getMemberSummary(
    actor: User,
    workspace: Workspace,
    userId: string,
  ): Promise<{ spaceCount: number; groupCount: number }> {
    this.assertCanManageMembers(actor, workspace);
    await this.requireWorkspaceUser(userId, workspace.id);

    const groupIds = await this.userGroupIds(userId, workspace.id);

    const result = await this.db
      .selectFrom('spaces')
      .select((eb) => eb.fn.count('spaces.id').as('count'))
      .where('spaces.workspaceId', '=', workspace.id)
      .where('spaces.deletedAt', 'is', null)
      .where((eb) =>
        this.accessibleSpaceExists(eb, userId, groupIds),
      )
      .executeTakeFirst();

    return {
      spaceCount: Number(result?.count ?? 0),
      groupCount: groupIds.length,
    };
  }

  async getMemberSpaces(
    actor: User,
    workspace: Workspace,
    userId: string,
    pagination: PaginationOptions,
  ) {
    this.assertCanManageMembers(actor, workspace);
    await this.requireWorkspaceUser(userId, workspace.id);

    const groupIds = await this.userGroupIds(userId, workspace.id);

    let query = this.db
      .selectFrom('spaces')
      .select([
        'spaces.id',
        'spaces.name',
        'spaces.slug',
        'spaces.logo',
        'spaces.archivedAt',
        'spaces.isPersonal',
      ])
      .where('spaces.workspaceId', '=', workspace.id)
      .where('spaces.deletedAt', 'is', null)
      .where((eb) => this.accessibleSpaceExists(eb, userId, groupIds));

    if (pagination.query) {
      query = query.where((eb) =>
        eb(
          eb.fn('lower', ['spaces.name']),
          'like',
          `%${pagination.query.toLowerCase()}%`,
        ),
      );
    }

    const result = await executeWithCursorPagination(query, {
      perPage: pagination.limit,
      cursor: pagination.cursor,
      beforeCursor: pagination.beforeCursor,
      fields: [
        { expression: 'spaces.name', direction: 'asc' },
        { expression: 'spaces.id', direction: 'asc' },
      ],
      parseCursor: (cursor) => ({
        name: cursor.name,
        id: cursor.id,
      }),
    });

    const spaceIds = result.items.map((space) => space.id);
    const membershipRows = spaceIds.length
      ? await this.db
          .selectFrom('spaceMembers')
          .leftJoin('groups', 'groups.id', 'spaceMembers.groupId')
          .select([
            'spaceMembers.spaceId',
            'spaceMembers.userId',
            'spaceMembers.groupId',
            'spaceMembers.role',
            'groups.name as groupName',
          ])
          .where('spaceMembers.spaceId', 'in', spaceIds)
          .where('spaceMembers.deletedAt', 'is', null)
          .where((eb) =>
            groupIds.length
              ? eb.or([
                  eb('spaceMembers.userId', '=', userId),
                  eb('spaceMembers.groupId', 'in', groupIds),
                ])
              : eb('spaceMembers.userId', '=', userId),
          )
          .execute()
      : [];

    const bySpace = new Map<string, typeof membershipRows>();
    for (const row of membershipRows) {
      const rows = bySpace.get(row.spaceId) ?? [];
      rows.push(row);
      bySpace.set(row.spaceId, rows);
    }

    return {
      items: result.items.map((space) => {
        const rows = bySpace.get(space.id) ?? [];
        const direct = rows.find((row) => row.userId === userId);
        const groupRows = rows.filter((row) => row.groupId);

        const role =
          direct?.role ??
          groupRows.reduce<string | null>(
            (best, row) =>
              !best ||
              (SPACE_ROLE_WEIGHT[row.role] ?? 0) >
                (SPACE_ROLE_WEIGHT[best] ?? 0)
                ? row.role
                : best,
            null,
          ) ??
          'reader';

        return {
          ...space,
          role,
          isDirect: !!direct,
          groups: groupRows
            .filter((row) => row.groupName)
            .map((row) => ({ id: row.groupId, name: row.groupName })),
        };
      }),
      meta: result.meta,
    };
  }

  async getMemberGroups(
    actor: User,
    workspace: Workspace,
    userId: string,
    pagination: PaginationOptions,
  ) {
    this.assertCanManageMembers(actor, workspace);
    await this.requireWorkspaceUser(userId, workspace.id);

    let query = this.db
      .selectFrom('groups')
      .select([
        'groups.id',
        'groups.name',
        'groups.isDefault',
        (eb) =>
          eb
            .selectFrom('groupUsers')
            .select((sub) => sub.fn.count('groupUsers.id').as('count'))
            .whereRef('groupUsers.groupId', '=', 'groups.id')
            .as('memberCount'),
        (eb) =>
          eb
            .selectFrom('spaceMembers')
            .innerJoin('spaces', 'spaces.id', 'spaceMembers.spaceId')
            .select((sub) => sub.fn.count('spaceMembers.id').as('count'))
            .whereRef('spaceMembers.groupId', '=', 'groups.id')
            .where('spaceMembers.deletedAt', 'is', null)
            .where('spaces.deletedAt', 'is', null)
            .as('spaceCount'),
      ])
      .where('groups.workspaceId', '=', workspace.id)
      .where('groups.deletedAt', 'is', null)
      .where((eb) =>
        eb.exists(
          eb
            .selectFrom('groupUsers')
            .select('groupUsers.id')
            .whereRef('groupUsers.groupId', '=', 'groups.id')
            .where('groupUsers.userId', '=', userId),
        ),
      );

    if (pagination.query) {
      query = query.where((eb) =>
        eb(
          eb.fn('lower', ['groups.name']),
          'like',
          `%${pagination.query.toLowerCase()}%`,
        ),
      );
    }

    const result = await executeWithCursorPagination(query, {
      perPage: pagination.limit,
      cursor: pagination.cursor,
      beforeCursor: pagination.beforeCursor,
      fields: [
        { expression: 'groups.name', direction: 'asc' },
        { expression: 'groups.id', direction: 'asc' },
      ],
      parseCursor: (cursor) => ({
        name: cursor.name,
        id: cursor.id,
      }),
    });

    return {
      items: result.items.map((group) => ({
        ...group,
        memberCount: Number(group.memberCount ?? 0),
        spaceCount: Number(group.spaceCount ?? 0),
      })),
      meta: result.meta,
    };
  }

  async getGroupSummary(
    actor: User,
    workspace: Workspace,
    groupId: string,
  ): Promise<{ spaceCount: number; memberCount: number }> {
    this.assertCanManageGroups(actor, workspace);
    await this.requireGroup(groupId, workspace.id);

    const [memberResult, spaceResult] = await Promise.all([
      this.db
        .selectFrom('groupUsers')
        .select((eb) => eb.fn.count('groupUsers.id').as('count'))
        .where('groupId', '=', groupId)
        .executeTakeFirst(),
      this.db
        .selectFrom('spaceMembers')
        .innerJoin('spaces', 'spaces.id', 'spaceMembers.spaceId')
        .select((eb) => eb.fn.count('spaceMembers.id').as('count'))
        .where('spaceMembers.groupId', '=', groupId)
        .where('spaceMembers.deletedAt', 'is', null)
        .where('spaces.deletedAt', 'is', null)
        .executeTakeFirst(),
    ]);

    return {
      spaceCount: Number(spaceResult?.count ?? 0),
      memberCount: Number(memberResult?.count ?? 0),
    };
  }

  async getGroupSpaces(
    actor: User,
    workspace: Workspace,
    groupId: string,
    pagination: PaginationOptions,
  ) {
    this.assertCanManageGroups(actor, workspace);
    await this.requireGroup(groupId, workspace.id);

    let query = this.db
      .selectFrom('spaces')
      .innerJoin('spaceMembers', 'spaceMembers.spaceId', 'spaces.id')
      .select([
        'spaces.id',
        'spaces.name',
        'spaces.slug',
        'spaces.logo',
        'spaces.archivedAt',
        'spaces.isPersonal',
        'spaceMembers.role',
      ])
      .where('spaces.workspaceId', '=', workspace.id)
      .where('spaces.deletedAt', 'is', null)
      .where('spaceMembers.groupId', '=', groupId)
      .where('spaceMembers.deletedAt', 'is', null);

    if (pagination.query) {
      query = query.where((eb) =>
        eb(
          eb.fn('lower', ['spaces.name']),
          'like',
          `%${pagination.query.toLowerCase()}%`,
        ),
      );
    }

    return executeWithCursorPagination(query, {
      perPage: pagination.limit,
      cursor: pagination.cursor,
      beforeCursor: pagination.beforeCursor,
      fields: [
        { expression: 'spaces.name', direction: 'asc' },
        { expression: 'spaces.id', direction: 'asc' },
      ],
      parseCursor: (cursor) => ({
        name: cursor.name,
        id: cursor.id,
      }),
    });
  }

  private accessibleSpaceExists(
    eb: any,
    userId: string,
    groupIds: string[],
  ) {
    return eb.exists(
      eb
        .selectFrom('spaceMembers')
        .select('spaceMembers.id')
        .whereRef('spaceMembers.spaceId', '=', 'spaces.id')
        .where('spaceMembers.deletedAt', 'is', null)
        .where((inner: any) =>
          groupIds.length
            ? inner.or([
                inner('spaceMembers.userId', '=', userId),
                inner('spaceMembers.groupId', 'in', groupIds),
              ])
            : inner('spaceMembers.userId', '=', userId),
        ),
    );
  }

  private async userGroupIds(
    userId: string,
    workspaceId: string,
  ): Promise<string[]> {
    const rows = await this.db
      .selectFrom('groupUsers')
      .innerJoin('groups', 'groups.id', 'groupUsers.groupId')
      .select('groupUsers.groupId')
      .where('groupUsers.userId', '=', userId)
      .where('groups.workspaceId', '=', workspaceId)
      .where('groups.deletedAt', 'is', null)
      .execute();

    return rows.map((row) => row.groupId);
  }

  private async requireWorkspaceUser(
    userId: string,
    workspaceId: string,
  ): Promise<void> {
    const user = await this.userRepo.findById(userId, workspaceId);
    if (!user) {
      throw new NotFoundException('User not found');
    }
  }

  private async requireGroup(
    groupId: string,
    workspaceId: string,
  ): Promise<void> {
    const group = await this.groupRepo.findById(groupId, workspaceId);
    if (!group) {
      throw new NotFoundException('Group not found');
    }
  }

  private assertCanManageMembers(actor: User, workspace: Workspace): void {
    const ability = this.workspaceAbility.createForUser(actor, workspace);
    if (
      ability.cannot(WorkspaceCaslAction.Manage, WorkspaceCaslSubject.Member)
    ) {
      throw new ForbiddenException();
    }
  }

  private assertCanManageGroups(actor: User, workspace: Workspace): void {
    const ability = this.workspaceAbility.createForUser(actor, workspace);
    if (
      ability.cannot(WorkspaceCaslAction.Manage, WorkspaceCaslSubject.Group)
    ) {
      throw new ForbiddenException();
    }
  }
}
