import { ConflictException, NotFoundException } from '@nestjs/common';
import { TemplateService } from './template.service';

const TEMPLATE_ID = '0195f9d2-7d3e-7b1a-9c3f-1a2b3c4d5e6f';
const PAGE_ID = '0195f9d2-7d3e-7b1a-9c3f-1a2b3c4d5e70';
const IMAGE_ID = '0195f9d2-7d3e-7b1a-9c3f-1a2b3c4d5e71';

const workspace = { id: 'workspace-id', settings: {} } as any;
const user = { id: 'user-id' } as any;

const page = {
  id: PAGE_ID,
  slugId: 'slug',
  title: 'From template',
  spaceId: 'space-id',
  workspaceId: 'workspace-id',
} as any;

const templateRow = (overrides: Record<string, unknown> = {}) =>
  ({
    id: TEMPLATE_ID,
    title: 'Onboarding',
    spaceId: 'space-id',
    workspaceId: 'workspace-id',
    creatorId: 'user-id',
    description: null,
    icon: null,
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    content: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Owner: ' },
            {
              type: 'templateVariable',
              attrs: { id: 'var-1', name: 'Owner', fieldType: 'text', options: [] },
            },
          ],
        },
        { type: 'image', attrs: { attachmentId: IMAGE_ID } },
      ],
    },
    ...overrides,
  }) as any;

function buildService(template: any = templateRow()) {
  const templateRepo = {
    findById: jest.fn(async () => template),
    findTemplates: jest.fn(),
    insertTemplate: jest.fn(),
    updateTemplate: jest.fn(),
    deleteTemplate: jest.fn(),
  };
  const attachmentRepo = {
    findByTemplateId: jest.fn(async () => [
      {
        id: IMAGE_ID,
        filePath: 'workspace/images/tpl.png',
        type: 'image',
        fileExt: '.png',
        workspaceId: 'workspace-id',
      },
    ]),
  };
  const pageRepo = { findById: jest.fn(async () => page) };
  const templateAccess = {
    findReadableTemplate: jest.fn(async () => template),
    findEditableTemplate: jest.fn(async () => template),
    canManageTemplate: jest.fn(async () => true),
    canManageWithContext: jest.fn((_item?: any) => true),
    getAccessibleSpaceIds: jest.fn(async () => ['space-id']),
    getPermissionContext: jest.fn(async () => ({
      workspaceAdmin: false,
      memberTemplatesAllowed: true,
      rolesBySpace: new Map(),
    })),
    assertCanCreate: jest.fn(),
    assertCanUseInSpace: jest.fn(),
    isWorkspaceAdmin: jest.fn(() => true),
  };
  const attachmentService = {
    copyAttachmentsToPage: jest.fn(),
    handleDeleteTemplateAttachments: jest.fn(),
  };
  const pageService = {
    create: jest.fn(async (..._args: any[]) => page),
    findById: jest.fn(async (..._args: any[]) => ({
      ...page,
      space: { slug: 'space' },
    })),
  };
  const pageAccessService = { validateCanEdit: jest.fn() };
  const transclusionService = {
    insertTransclusionsForPages: jest.fn(),
    insertReferencesForPages: jest.fn(),
  };
  const eventEmitter = { emit: jest.fn() };
  const auditService = { log: jest.fn() };
  const db = {
    selectFrom: () => ({
      select: () => ({
        where: () => ({ where: () => ({ executeTakeFirst: async () => ({ id: 'space-id', deletedAt: null }) }) }),
      }),
    }),
  };

  const service = new TemplateService(
    templateRepo as any,
    attachmentRepo as any,
    pageRepo as any,
    templateAccess as any,
    attachmentService as any,
    pageService as any,
    pageAccessService as any,
    transclusionService as any,
    eventEmitter as any,
    auditService as any,
    db as any,
  );

  return {
    service,
    templateRepo,
    attachmentRepo,
    pageRepo,
    templateAccess,
    attachmentService,
    pageService,
    pageAccessService,
    transclusionService,
    eventEmitter,
    auditService,
  };
}

describe('TemplateService', () => {
  describe('apply', () => {
    it('renders variables and hands the page its own attachment copy', async () => {
      const { service, attachmentService, pageAccessService } = buildService();

      const result = await service.applyTemplate(
        {
          templateId: TEMPLATE_ID,
          pageId: PAGE_ID,
          variableValues: { 'var-1': 'Ada' },
        },
        user,
        workspace,
      );

      const rendered = result.content as any;
      const paragraph = rendered.content[0];
      expect(paragraph.content[1]).toEqual({ type: 'text', text: 'Ada' });

      const image = rendered.content[1];
      expect(image.attrs.attachmentId).not.toBe(IMAGE_ID);

      expect(pageAccessService.validateCanEdit).toHaveBeenCalledWith(page, user);
      const [attachments, idMap, owner, creatorId] =
        attachmentService.copyAttachmentsToPage.mock.calls[0];
      expect(attachments).toHaveLength(1);
      expect(idMap.get(IMAGE_ID)).toBe(image.attrs.attachmentId);
      expect(owner).toEqual({ id: PAGE_ID, spaceId: 'space-id' });
      expect(creatorId).toBe('user-id');
    });

    it('refuses a template revision the user has not seen', async () => {
      const { service, attachmentService } = buildService();

      await expect(
        service.applyTemplate(
          {
            templateId: TEMPLATE_ID,
            pageId: PAGE_ID,
            templateUpdatedAt: '2025-12-31T00:00:00.000Z',
          },
          user,
          workspace,
        ),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(attachmentService.copyAttachmentsToPage).not.toHaveBeenCalled();
    });

    it('needs an existing page', async () => {
      const { service, pageRepo } = buildService();
      pageRepo.findById.mockResolvedValue(undefined);

      await expect(
        service.applyTemplate(
          { templateId: TEMPLATE_ID, pageId: PAGE_ID },
          user,
          workspace,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('leaves attachments the template does not own alone', async () => {
      const { service, attachmentRepo, attachmentService } = buildService();
      attachmentRepo.findByTemplateId.mockResolvedValue([]);

      const result = await service.applyTemplate(
        { templateId: TEMPLATE_ID, pageId: PAGE_ID },
        user,
        workspace,
      );

      expect((result.content as any).content[1].attrs.attachmentId).toBe(
        IMAGE_ID,
      );
      expect(attachmentService.copyAttachmentsToPage).not.toHaveBeenCalled();
    });
  });

  describe('use', () => {
    it('creates a page from the rendered template and copies its files', async () => {
      const {
        service,
        pageService,
        attachmentService,
        transclusionService,
        eventEmitter,
        templateAccess,
      } = buildService();

      const result = await service.useTemplate(
        {
          templateId: TEMPLATE_ID,
          spaceId: 'space-id',
          variableValues: { 'var-1': 'Ada' },
        },
        user,
        workspace,
      );

      expect(templateAccess.assertCanUseInSpace).toHaveBeenCalledWith(
        'space-id',
        user,
      );

      const [, , dto] = pageService.create.mock.calls[0];
      expect(dto.title).toBe('Onboarding');
      expect(dto.spaceId).toBe('space-id');
      expect(dto.format).toBe('json');
      // the page content already points at the copies, never at the template
      expect(dto.content.content[1].attrs.attachmentId).not.toBe(IMAGE_ID);

      expect(attachmentService.copyAttachmentsToPage).toHaveBeenCalled();
      expect(transclusionService.insertTransclusionsForPages).toHaveBeenCalledWith([
        expect.objectContaining({ id: PAGE_ID }),
      ]);
      expect(eventEmitter.emit).toHaveBeenCalledWith(
        expect.stringContaining('page'),
        { pageIds: [PAGE_ID], workspaceId: 'workspace-id' },
      );
      expect((result as any).space).toEqual({ slug: 'space' });
    });

    it('refuses a stale template revision', async () => {
      const { service, pageService } = buildService();

      await expect(
        service.useTemplate(
          {
            templateId: TEMPLATE_ID,
            spaceId: 'space-id',
            templateUpdatedAt: '2025-12-31T00:00:00.000Z',
          },
          user,
          workspace,
        ),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(pageService.create).not.toHaveBeenCalled();
    });
  });

  describe('delete', () => {
    it('removes stored files before the row and audits the deletion', async () => {
      const { service, attachmentService, templateRepo, auditService, templateAccess } =
        buildService();

      await service.deleteTemplate({ templateId: TEMPLATE_ID }, user, workspace);

      expect(templateAccess.findEditableTemplate).toHaveBeenCalled();
      expect(attachmentService.handleDeleteTemplateAttachments).toHaveBeenCalledWith(
        TEMPLATE_ID,
      );
      expect(templateRepo.deleteTemplate).toHaveBeenCalledWith(
        TEMPLATE_ID,
        'workspace-id',
      );
      expect(auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          event: 'template.deleted',
          resourceType: 'template',
          resourceId: TEMPLATE_ID,
        }),
      );
    });

    it('still deletes the row when a stored file cannot be removed', async () => {
      const { service, attachmentService, templateRepo } = buildService();
      attachmentService.handleDeleteTemplateAttachments.mockRejectedValue(
        new Error('storage down'),
      );

      await service.deleteTemplate({ templateId: TEMPLATE_ID }, user, workspace);

      expect(templateRepo.deleteTemplate).toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('rejects content that is not a document', async () => {
      const { service } = buildService();

      await expect(
        service.updateTemplate(
          { templateId: TEMPLATE_ID, content: { type: 'paragraph' } },
          user,
          workspace,
        ),
      ).rejects.toBeInstanceOf(Error);
    });

    it('never lets a member move a template out of their space', async () => {
      const { service, templateRepo, templateAccess } = buildService();
      templateAccess.isWorkspaceAdmin.mockReturnValue(false);

      await expect(
        service.updateTemplate(
          { templateId: TEMPLATE_ID, spaceId: null },
          user,
          workspace,
        ),
      ).rejects.toBeInstanceOf(Error);

      expect(templateRepo.updateTemplate).not.toHaveBeenCalled();
    });
  });

  describe('list', () => {
    it('marks which templates the caller may edit', async () => {
      const { service, templateRepo, templateAccess } = buildService();
      templateRepo.findTemplates.mockResolvedValue({
        items: [templateRow(), templateRow({ id: 'other', spaceId: null })],
        meta: { hasNextPage: false },
      });
      templateAccess.canManageWithContext.mockImplementation(
        (item: any) => item.spaceId !== null,
      );

      const result = await service.getTemplates(user, workspace, {
        limit: 30,
      } as any);

      expect(result.items.map((item) => item.permissions.canEdit)).toEqual([
        true,
        false,
      ]);
      expect(templateAccess.getAccessibleSpaceIds).toHaveBeenCalledWith(
        user,
        workspace,
      );
    });
  });
});
