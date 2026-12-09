import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { TemplateRepo } from '@docmost/db/repos/template/template.repo';
import { SpaceMemberRepo } from '@docmost/db/repos/space/space-member.repo';
import { SpaceRole } from '../../../common/helpers/types/permission';
import {
  SpaceCaslAction,
  SpaceCaslSubject,
} from '../../casl/interfaces/space-ability.type';
import {
  WorkspaceCaslAction,
  WorkspaceCaslSubject,
} from '../../casl/interfaces/workspace-ability.type';
import SpaceAbilityFactory from '../../casl/abilities/space-ability.factory';
import WorkspaceAbilityFactory from '../../casl/abilities/workspace-ability.factory';
import { Template, User, Workspace } from '@docmost/db/types/entity.types';

export type TemplatePermissionContext = {
  /** Workspace owner/admin: manages every template, including global ones. */
  workspaceAdmin: boolean;
  /** workspace.settings.templates.allowMemberTemplates */
  memberTemplatesAllowed: boolean;
  /** Highest space role per space id, for the spaces in play. */
  rolesBySpace: Map<string, SpaceRole>;
};

@Injectable()
export class TemplateAccessService {
  constructor(
    private readonly templateRepo: TemplateRepo,
    private readonly spaceMemberRepo: SpaceMemberRepo,
    private readonly spaceAbility: SpaceAbilityFactory,
    private readonly workspaceAbility: WorkspaceAbilityFactory,
    @InjectKysely() private readonly db: KyselyDB,
  ) {}

  isWorkspaceAdmin(user: User, workspace: Workspace): boolean {
    return this.workspaceAbility
      .createForUser(user, workspace)
      .can(WorkspaceCaslAction.Manage, WorkspaceCaslSubject.Template);
  }

  isMemberTemplatesAllowed(workspace: Workspace): boolean {
    const settings = workspace?.settings as
      | { templates?: { allowMemberTemplates?: boolean } }
      | null
      | undefined;
    return settings?.templates?.allowMemberTemplates === true;
  }

  /** Spaces a user may read templates from. */
  async getAccessibleSpaceIds(user: User, workspace: Workspace): Promise<string[]> {
    if (this.isWorkspaceAdmin(user, workspace)) {
      const rows = await this.db
        .selectFrom('spaces')
        .select('id')
        .where('workspaceId', '=', workspace.id)
        .where('deletedAt', 'is', null)
        .execute();
      return rows.map((row) => row.id);
    }

    return this.spaceMemberRepo.getUserSpaceIds(user.id);
  }

  async getPermissionContext(
    user: User,
    workspace: Workspace,
    spaceIds: Array<string | null | undefined>,
  ): Promise<TemplatePermissionContext> {
    const workspaceAdmin = this.isWorkspaceAdmin(user, workspace);
    const ids = Array.from(
      new Set(spaceIds.filter((id): id is string => Boolean(id))),
    );

    const rolesBySpace = new Map<string, SpaceRole>();
    if (ids.length > 0) {
      const roles = await this.spaceMemberRepo.getUserRolesForSpaces(
        user.id,
        ids,
      );
      for (const { spaceId, role } of roles) {
        const current = rolesBySpace.get(spaceId);
        if (!current || roleRank(role as SpaceRole) > roleRank(current)) {
          rolesBySpace.set(spaceId, role as SpaceRole);
        }
      }
    }

    return {
      workspaceAdmin,
      memberTemplatesAllowed: this.isMemberTemplatesAllowed(workspace),
      rolesBySpace,
    };
  }

  canReadWithContext(
    template: Pick<Template, 'spaceId'>,
    context: TemplatePermissionContext,
  ): boolean {
    // Workspace-wide templates are readable by every member.
    if (!template.spaceId) {
      return true;
    }
    return context.rolesBySpace.has(template.spaceId);
  }

  canManageWithContext(
    template: Pick<Template, 'spaceId' | 'creatorId'>,
    user: User,
    context: TemplatePermissionContext,
  ): boolean {
    if (context.workspaceAdmin) {
      return true;
    }

    if (!template.spaceId) {
      return false;
    }

    const role = context.rolesBySpace.get(template.spaceId);

    if (role === SpaceRole.ADMIN) {
      return true;
    }

    if (role === SpaceRole.WRITER) {
      return context.memberTemplatesAllowed && template.creatorId === user.id;
    }

    return false;
  }

  async canReadTemplate(
    template: Template,
    user: User,
    workspace: Workspace,
  ): Promise<boolean> {
    const context = await this.getPermissionContext(user, workspace, [
      template.spaceId,
    ]);
    return this.canReadWithContext(template, context);
  }

  async canManageTemplate(
    template: Template,
    user: User,
    workspace: Workspace,
  ): Promise<boolean> {
    const context = await this.getPermissionContext(user, workspace, [
      template.spaceId,
    ]);
    return this.canManageWithContext(template, user, context);
  }

  async findReadableTemplate(
    templateId: string,
    user: User,
    workspace: Workspace,
    opts?: { includeContent?: boolean },
  ): Promise<Template> {
    const template = await this.templateRepo.findById(templateId, workspace.id, {
      includeContent: opts?.includeContent ?? true,
    });

    if (!template) {
      throw new NotFoundException('Template not found');
    }

    if (!(await this.canReadTemplate(template, user, workspace))) {
      throw new NotFoundException('Template not found');
    }

    return template;
  }

  /**
   * Contract used by the attachment controller: a template is only an upload
   * target for users who could edit it in the template editor.
   */
  async findEditableTemplate(
    templateId: string,
    user: User,
    workspace: Workspace,
  ): Promise<Template> {
    const template = await this.templateRepo.findById(templateId, workspace.id);

    if (!template) {
      throw new NotFoundException('Template not found');
    }

    if (!(await this.canManageTemplate(template, user, workspace))) {
      throw new ForbiddenException('You cannot edit this template');
    }

    return template;
  }

  /** Creating a template in a scope the user may write to. */
  async assertCanCreate(
    user: User,
    workspace: Workspace,
    spaceId?: string | null,
  ): Promise<void> {
    if (this.isWorkspaceAdmin(user, workspace)) {
      return;
    }

    if (!spaceId) {
      throw new ForbiddenException(
        'Only workspace admins can create workspace-wide templates',
      );
    }

    if (!this.isMemberTemplatesAllowed(workspace)) {
      throw new ForbiddenException(
        'Members are not allowed to create templates',
      );
    }

    const ability = await this.spaceAbility.createForUser(user, spaceId);
    if (ability.cannot(SpaceCaslAction.Manage, SpaceCaslSubject.Template)) {
      throw new ForbiddenException(
        'You need write access to this space to create a template',
      );
    }
  }

  /** Using a template means creating a page, so the target space must allow it. */
  async assertCanUseInSpace(spaceId: string, user: User): Promise<void> {
    const ability = await this.spaceAbility.createForUser(user, spaceId);
    if (ability.cannot(SpaceCaslAction.Create, SpaceCaslSubject.Page)) {
      throw new ForbiddenException('You cannot create pages in this space');
    }
  }
}

function roleRank(role: SpaceRole): number {
  switch (role) {
    case SpaceRole.ADMIN:
      return 3;
    case SpaceRole.WRITER:
      return 2;
    case SpaceRole.READER:
      return 1;
    default:
      return 0;
  }
}
