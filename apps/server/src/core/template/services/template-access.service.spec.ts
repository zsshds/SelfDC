import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { TemplateAccessService } from './template-access.service';

const SPACE_ID = '0195f9d2-7d3e-7b1a-9c3f-1a2b3c4d5e6f';
const OTHER_SPACE_ID = '0195f9d2-7d3e-7b1a-9c3f-1a2b3c4d5e70';
const TEMPLATE_ID = '0195f9d2-7d3e-7b1a-9c3f-1a2b3c4d5e71';

const workspace = (allowMemberTemplates: boolean) =>
  ({
    id: 'workspace-id',
    settings: { templates: { allowMemberTemplates } },
  }) as any;

const user = (role: string) => ({ id: 'user-id', role }) as any;

function buildService(options: {
  isWorkspaceAdmin: boolean;
  roles: { spaceId: string; role: string }[];
  memberTemplatesAllowed: boolean;
  canWriteSpace: boolean;
  canCreatePage: boolean;
  template?: any;
}) {
  const templateRepo = {
    findById: jest.fn(async () => options.template),
  };
  const spaceMemberRepo = {
    getUserSpaceIds: jest.fn(async () => options.roles.map((r) => r.spaceId)),
    getUserRolesForSpaces: jest.fn(async () => options.roles),
  };
  const spaceAbility = {
    createForUser: jest.fn(async () => ({
      can: () => options.canWriteSpace,
      cannot: () => !options.canWriteSpace,
    })),
  };
  const workspaceAbility = {
    createForUser: () => ({
      can: () => options.isWorkspaceAdmin,
    }),
  };
  const db = {
    selectFrom: () => ({
      select: () => ({
        where: () => ({
          where: () => ({
            execute: async () => [{ id: SPACE_ID }, { id: OTHER_SPACE_ID }],
          }),
        }),
      }),
    }),
  };

  const service = new TemplateAccessService(
    templateRepo as any,
    spaceMemberRepo as any,
    spaceAbility as any,
    workspaceAbility as any,
    db as any,
  );

  return { service, templateRepo, spaceMemberRepo, spaceAbility };
}

const template = (overrides: Record<string, unknown> = {}) =>
  ({
    id: TEMPLATE_ID,
    workspaceId: 'workspace-id',
    spaceId: SPACE_ID,
    creatorId: 'someone-else',
    ...overrides,
  }) as any;

describe('TemplateAccessService', () => {
  describe('reading', () => {
    it('lets any member read a workspace-wide template', async () => {
      const { service } = buildService({
        isWorkspaceAdmin: false,
        roles: [],
        memberTemplatesAllowed: false,
        canWriteSpace: false,
        canCreatePage: false,
      });

      await expect(
        service.canReadTemplate(
          template({ spaceId: null }),
          user('member'),
          workspace(false),
        ),
      ).resolves.toBe(true);
    });

    it('hides a space template from users outside the space', async () => {
      const { service } = buildService({
        isWorkspaceAdmin: false,
        roles: [{ spaceId: OTHER_SPACE_ID, role: 'reader' }],
        memberTemplatesAllowed: false,
        canWriteSpace: false,
        canCreatePage: false,
      });

      await expect(
        service.canReadTemplate(template(), user('member'), workspace(false)),
      ).resolves.toBe(false);
    });

    it('answers 404 instead of leaking that a template exists', async () => {
      const { service } = buildService({
        isWorkspaceAdmin: false,
        roles: [],
        memberTemplatesAllowed: false,
        canWriteSpace: false,
        canCreatePage: false,
        template: template(),
      });

      await expect(
        service.findReadableTemplate(TEMPLATE_ID, user('member'), workspace(false)),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('managing', () => {
    it('lets space admins manage every template in their space', async () => {
      const { service } = buildService({
        isWorkspaceAdmin: false,
        roles: [{ spaceId: SPACE_ID, role: 'admin' }],
        memberTemplatesAllowed: false,
        canWriteSpace: true,
        canCreatePage: false,
      });

      await expect(
        service.canManageTemplate(template(), user('member'), workspace(false)),
      ).resolves.toBe(true);
    });

    it('lets writers manage their own template when members are allowed to', async () => {
      const { service } = buildService({
        isWorkspaceAdmin: false,
        roles: [{ spaceId: SPACE_ID, role: 'writer' }],
        memberTemplatesAllowed: true,
        canWriteSpace: true,
        canCreatePage: true,
      });

      await expect(
        service.canManageTemplate(
          template({ creatorId: 'user-id' }),
          user('member'),
          workspace(true),
        ),
      ).resolves.toBe(true);
    });

    it('stops writers from editing someone else’s template', async () => {
      const { service } = buildService({
        isWorkspaceAdmin: false,
        roles: [{ spaceId: SPACE_ID, role: 'writer' }],
        memberTemplatesAllowed: true,
        canWriteSpace: true,
        canCreatePage: true,
      });

      await expect(
        service.canManageTemplate(template(), user('member'), workspace(true)),
      ).resolves.toBe(false);
    });

    it('stops readers from editing templates', async () => {
      const { service } = buildService({
        isWorkspaceAdmin: false,
        roles: [{ spaceId: SPACE_ID, role: 'reader' }],
        memberTemplatesAllowed: true,
        canWriteSpace: false,
        canCreatePage: false,
      });

      await expect(
        service.canManageTemplate(
          template({ creatorId: 'user-id' }),
          user('member'),
          workspace(true),
        ),
      ).resolves.toBe(false);
    });

    it('only workspace admins manage workspace-wide templates', async () => {
      const { service } = buildService({
        isWorkspaceAdmin: false,
        roles: [{ spaceId: SPACE_ID, role: 'admin' }],
        memberTemplatesAllowed: true,
        canWriteSpace: true,
        canCreatePage: false,
      });

      await expect(
        service.canManageTemplate(
          template({ spaceId: null, creatorId: 'user-id' }),
          user('member'),
          workspace(true),
        ),
      ).resolves.toBe(false);
    });
  });

  describe('creating', () => {
    it('refuses workspace-wide templates to non-admins', async () => {
      const { service } = buildService({
        isWorkspaceAdmin: false,
        roles: [],
        memberTemplatesAllowed: true,
        canWriteSpace: true,
        canCreatePage: false,
      });

      await expect(
        service.assertCanCreate(user('member'), workspace(true), null),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('refuses members when the workspace opted out', async () => {
      const { service } = buildService({
        isWorkspaceAdmin: false,
        roles: [{ spaceId: SPACE_ID, role: 'writer' }],
        memberTemplatesAllowed: false,
        canWriteSpace: true,
        canCreatePage: true,
      });

      await expect(
        service.assertCanCreate(user('member'), workspace(false), SPACE_ID),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('allows space writers when the workspace opted in', async () => {
      const { service } = buildService({
        isWorkspaceAdmin: false,
        roles: [{ spaceId: SPACE_ID, role: 'writer' }],
        memberTemplatesAllowed: true,
        canWriteSpace: true,
        canCreatePage: true,
      });

      await expect(
        service.assertCanCreate(user('member'), workspace(true), SPACE_ID),
      ).resolves.toBeUndefined();
    });
  });

  describe('using', () => {
    it('requires page-create rights in the target space', async () => {
      const { service } = buildService({
        isWorkspaceAdmin: false,
        roles: [{ spaceId: SPACE_ID, role: 'reader' }],
        memberTemplatesAllowed: false,
        canWriteSpace: false,
        canCreatePage: false,
      });

      await expect(
        service.assertCanUseInSpace(SPACE_ID, user('member')),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('scope lookup', () => {
    it('returns every space of the workspace for admins', async () => {
      const { service, spaceMemberRepo } = buildService({
        isWorkspaceAdmin: true,
        roles: [],
        memberTemplatesAllowed: false,
        canWriteSpace: true,
        canCreatePage: true,
      });

      await expect(
        service.getAccessibleSpaceIds(user('admin'), workspace(false)),
      ).resolves.toEqual([SPACE_ID, OTHER_SPACE_ID]);
      expect(spaceMemberRepo.getUserSpaceIds).not.toHaveBeenCalled();
    });

    it('returns the memberships for everyone else', async () => {
      const { service } = buildService({
        isWorkspaceAdmin: false,
        roles: [{ spaceId: SPACE_ID, role: 'writer' }],
        memberTemplatesAllowed: false,
        canWriteSpace: true,
        canCreatePage: true,
      });

      await expect(
        service.getAccessibleSpaceIds(user('member'), workspace(false)),
      ).resolves.toEqual([SPACE_ID]);
    });
  });
});
