import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { v7 as uuid7 } from 'uuid';
import type { JSONContent } from '@tiptap/core';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { TemplateRepo } from '@docmost/db/repos/template/template.repo';
import { AttachmentRepo } from '@docmost/db/repos/attachment/attachment.repo';
import { PageRepo } from '@docmost/db/repos/page/page.repo';
import {
  InsertableTemplate,
  Page,
  Template,
  UpdatableTemplate,
  User,
  Workspace,
} from '@docmost/db/types/entity.types';
import { CursorPaginationResult } from '@docmost/db/pagination/cursor-pagination';
import { AuditEvent, AuditResource } from '../../../common/events/audit-events';
import { EventName } from '../../../common/events/event.contants';
import {
  AUDIT_SERVICE,
  IAuditService,
} from '../../../integrations/audit/audit.service';
import { jsonToText } from '../../../collaboration/collaboration.util';
import { AttachmentService } from '../../attachment/services/attachment.service';
import { PageService } from '../../page/services/page.service';
import { PageAccessService } from '../../page/page-access/page-access.service';
import { TransclusionService } from '../../page/transclusion/transclusion.service';
import { TemplateAccessService } from './template-access.service';
import {
  ApplyTemplateDto,
  CreateTemplateDto,
  DeleteTemplateDto,
  ListTemplatesDto,
  TEMPLATE_CONTENT_MAX_BYTES,
  UpdateTemplateDto,
  UseTemplateDto,
} from '../dto/template.dto';
import {
  collectTemplateAttachmentIds,
  normalizeVariableValues,
  remapTemplateAttachmentIds,
  renderTemplateContent,
} from '../helpers/template-render';

export type TemplateWithPermissions = Template & {
  permissions?: { canEdit: boolean };
};

const EMPTY_DOCUMENT: JSONContent = {
  type: 'doc',
  content: [{ type: 'paragraph', attrs: { textAlign: 'left' } }],
};

@Injectable()
export class TemplateService {
  private readonly logger = new Logger(TemplateService.name);

  constructor(
    private readonly templateRepo: TemplateRepo,
    private readonly attachmentRepo: AttachmentRepo,
    private readonly pageRepo: PageRepo,
    private readonly templateAccess: TemplateAccessService,
    private readonly attachmentService: AttachmentService,
    private readonly pageService: PageService,
    private readonly pageAccessService: PageAccessService,
    private readonly transclusionService: TransclusionService,
    private readonly eventEmitter: EventEmitter2,
    @Inject(AUDIT_SERVICE) private readonly auditService: IAuditService,
    @InjectKysely() private readonly db: KyselyDB,
  ) {}

  async getTemplates(
    user: User,
    workspace: Workspace,
    dto: ListTemplatesDto,
  ): Promise<CursorPaginationResult<TemplateWithPermissions>> {
    if (dto.spaceId) {
      await this.assertSpaceExists(dto.spaceId, workspace.id);
    }

    const accessibleSpaceIds = await this.templateAccess.getAccessibleSpaceIds(
      user,
      workspace,
    );

    const result = await this.templateRepo.findTemplates(
      workspace.id,
      accessibleSpaceIds,
      dto,
      { spaceId: dto.spaceId ?? undefined },
    );

    const context = await this.templateAccess.getPermissionContext(
      user,
      workspace,
      result.items.map((template) => template.spaceId),
    );

    return {
      ...result,
      items: result.items.map((template) => ({
        ...template,
        permissions: {
          canEdit: this.templateAccess.canManageWithContext(
            template,
            user,
            context,
          ),
        },
      })),
    };
  }

  async getTemplate(
    templateId: string,
    user: User,
    workspace: Workspace,
  ): Promise<TemplateWithPermissions> {
    const template = await this.templateAccess.findReadableTemplate(
      templateId,
      user,
      workspace,
      { includeContent: true },
    );

    return this.decorate(template, user, workspace);
  }

  async createTemplate(
    dto: CreateTemplateDto,
    user: User,
    workspace: Workspace,
  ): Promise<TemplateWithPermissions> {
    await this.templateAccess.assertCanCreate(user, workspace, dto.spaceId);

    if (dto.spaceId) {
      await this.assertSpaceExists(dto.spaceId, workspace.id);
    }

    const insertable: InsertableTemplate = {
      title: dto.title.trim(),
      spaceId: dto.spaceId ?? null,
      workspaceId: workspace.id,
      creatorId: user.id,
      lastUpdatedById: user.id,
      content: EMPTY_DOCUMENT,
      textContent: '',
    };

    const inserted = await this.templateRepo.insertTemplate(insertable);
    const template = await this.templateRepo.findById(inserted.id, workspace.id, {
      includeContent: true,
    });

    this.auditService.log({
      event: AuditEvent.TEMPLATE_CREATED,
      resourceType: AuditResource.TEMPLATE,
      resourceId: template.id,
      spaceId: template.spaceId ?? undefined,
      changes: {
        after: {
          title: template.title,
          spaceId: template.spaceId,
        },
      },
    });

    return this.decorate(template, user, workspace);
  }

  async updateTemplate(
    dto: UpdateTemplateDto,
    user: User,
    workspace: Workspace,
  ): Promise<TemplateWithPermissions> {
    const template = await this.templateAccess.findEditableTemplate(
      dto.templateId,
      user,
      workspace,
    );

    const updates: UpdatableTemplate = { lastUpdatedById: user.id };
    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};

    if (typeof dto.title !== 'undefined') {
      const title = dto.title.trim();
      if (!title) {
        throw new BadRequestException('Title cannot be empty');
      }
      updates.title = title;
      if (title !== template.title) {
        before.title = template.title;
        after.title = title;
      }
    }

    if (typeof dto.description !== 'undefined') {
      if (dto.description !== template.description) {
        before.description = template.description;
        after.description = dto.description;
      }
      updates.description = dto.description;
    }

    if (typeof dto.icon !== 'undefined') {
      if (dto.icon !== template.icon) {
        before.icon = template.icon;
        after.icon = dto.icon;
      }
      updates.icon = dto.icon;
    }

    if (typeof dto.spaceId !== 'undefined' && dto.spaceId !== template.spaceId) {
      await this.assertCanMoveToScope(dto.spaceId, template, user, workspace);
      before.spaceId = template.spaceId;
      after.spaceId = dto.spaceId;
      updates.spaceId = dto.spaceId;
    }

    if (typeof dto.content !== 'undefined') {
      const content = this.validateContent(dto.content);
      updates.content = content;
      updates.textContent = this.toTextContent(content);
    }

    await this.templateRepo.updateTemplate(updates, template.id, workspace.id);

    if (Object.keys(after).length > 0) {
      this.auditService.log({
        event: AuditEvent.TEMPLATE_UPDATED,
        resourceType: AuditResource.TEMPLATE,
        resourceId: template.id,
        spaceId: (updates.spaceId ?? template.spaceId) ?? undefined,
        changes: { before, after },
      });
    }

    return this.getTemplate(template.id, user, workspace);
  }

  async deleteTemplate(
    dto: DeleteTemplateDto,
    user: User,
    workspace: Workspace,
  ): Promise<void> {
    const template = await this.templateAccess.findEditableTemplate(
      dto.templateId,
      user,
      workspace,
    );

    // Attachments first: the rows cascade with the template, the stored files
    // do not.
    try {
      await this.attachmentService.handleDeleteTemplateAttachments(template.id);
    } catch (err) {
      this.logger.error(
        `Failed to delete attachments of template ${template.id}`,
        err as Error,
      );
    }

    await this.templateRepo.deleteTemplate(template.id, workspace.id);

    this.auditService.log({
      event: AuditEvent.TEMPLATE_DELETED,
      resourceType: AuditResource.TEMPLATE,
      resourceId: template.id,
      spaceId: template.spaceId ?? undefined,
      changes: {
        before: { title: template.title, spaceId: template.spaceId },
      },
    });
  }

  /**
   * Renders a template for the "use in this empty page" flow. The editor stays
   * the writer, so nothing is persisted here beyond the attachment copies.
   */
  async applyTemplate(
    dto: ApplyTemplateDto,
    user: User,
    workspace: Workspace,
  ): Promise<TemplateWithPermissions> {
    const template = await this.templateAccess.findReadableTemplate(
      dto.templateId,
      user,
      workspace,
      { includeContent: true },
    );

    this.assertRevision(dto.templateUpdatedAt, template);

    const page = await this.pageRepo.findById(dto.pageId);
    if (!page || page.deletedAt || page.workspaceId !== workspace.id) {
      throw new NotFoundException('Page not found');
    }

    await this.pageAccessService.validateCanEdit(page, user);

    const rendered = renderTemplateContent(
      template.content as JSONContent | null,
      normalizeVariableValues(dto.variableValues),
    );

    const remapped = await this.copyAttachmentsForPage(
      template,
      rendered,
      page,
      user.id,
    );

    return {
      ...template,
      content: remapped,
      permissions: { canEdit: true },
    };
  }

  /** Renders a template into a brand-new page. */
  async useTemplate(
    dto: UseTemplateDto,
    user: User,
    workspace: Workspace,
  ): Promise<Page> {
    const template = await this.templateAccess.findReadableTemplate(
      dto.templateId,
      user,
      workspace,
      { includeContent: true },
    );

    this.assertRevision(dto.templateUpdatedAt, template);
    await this.assertSpaceExists(dto.spaceId, workspace.id);
    await this.templateAccess.assertCanUseInSpace(dto.spaceId, user);

    const rendered = renderTemplateContent(
      template.content as JSONContent | null,
      normalizeVariableValues(dto.variableValues),
    );

    const templateAttachments = await this.attachmentRepo.findByTemplateId(
      template.id,
    );
    const attachmentIdMap = this.buildAttachmentIdMap(
      rendered,
      templateAttachments.map((attachment) => attachment.id),
    );
    const content = remapTemplateAttachmentIds(rendered, attachmentIdMap);

    const page = await this.pageService.create(
      user.id,
      workspace.id,
      {
        title: template.title || undefined,
        icon: template.icon || undefined,
        spaceId: dto.spaceId,
        parentPageId: dto.parentPageId,
        content,
        format: 'json',
      },
    );

    if (attachmentIdMap.size > 0) {
      const referenced = templateAttachments.filter((attachment) =>
        attachmentIdMap.has(attachment.id),
      );
      await this.attachmentService.copyAttachmentsToPage(
        referenced,
        attachmentIdMap,
        { id: page.id, spaceId: page.spaceId },
        user.id,
      );
    }

    // Templates are imported outside the collaborative editor, so the derived
    // rows the editor would normally maintain have to be seeded here.
    try {
      await this.transclusionService.insertTransclusionsForPages([
        { id: page.id, workspaceId: workspace.id, content },
      ]);
      await this.transclusionService.insertReferencesForPages([
        { id: page.id, workspaceId: workspace.id, content },
      ]);
    } catch (err) {
      this.logger.error(
        `Failed to index transclusions for page ${page.id} created from a template`,
        err as Error,
      );
    }

    this.eventEmitter.emit(EventName.PAGE_CREATED, {
      pageIds: [page.id],
      workspaceId: workspace.id,
    });

    return this.pageService.findById(page.id, false, false, true);
  }

  private async decorate(
    template: Template,
    user: User,
    workspace: Workspace,
  ): Promise<TemplateWithPermissions> {
    const canEdit = await this.templateAccess.canManageTemplate(
      template,
      user,
      workspace,
    );
    return { ...template, permissions: { canEdit } };
  }

  private assertRevision(
    expected: string | undefined,
    template: Template,
  ): void {
    if (!expected) {
      return;
    }

    const expectedTime = new Date(expected).getTime();
    if (Number.isNaN(expectedTime)) {
      return;
    }

    if (expectedTime !== new Date(template.updatedAt).getTime()) {
      throw new ConflictException(
        'This template changed since you opened it. Reload it and try again.',
      );
    }
  }

  private async assertCanMoveToScope(
    spaceId: string | null,
    template: Template,
    user: User,
    workspace: Workspace,
  ): Promise<void> {
    if (!spaceId) {
      if (!this.templateAccess.isWorkspaceAdmin(user, workspace)) {
        throw new BadRequestException(
          'Only workspace admins can make a template workspace-wide',
        );
      }
      return;
    }

    await this.assertSpaceExists(spaceId, workspace.id);
    await this.templateAccess.assertCanCreate(user, workspace, spaceId);

    // Moving a template the user can only read would otherwise be a silent
    // way to gain edit rights over it in the target space.
    const canManageTarget = await this.templateAccess.canManageTemplate(
      { ...template, spaceId },
      user,
      workspace,
    );
    if (!canManageTarget) {
      throw new BadRequestException(
        'You cannot manage templates in the target space',
      );
    }
  }

  private async assertSpaceExists(
    spaceId: string,
    workspaceId: string,
  ): Promise<void> {
    const space = await this.db
      .selectFrom('spaces')
      .select(['id', 'deletedAt'])
      .where('id', '=', spaceId)
      .where('workspaceId', '=', workspaceId)
      .executeTakeFirst();

    if (!space || space.deletedAt) {
      throw new NotFoundException('Space not found');
    }
  }

  /** Best effort: a malformed document must not fail the save. */
  private toTextContent(content: JSONContent): string {
    try {
      return jsonToText(content);
    } catch (err) {
      this.logger.warn(`Failed to derive template text: ${err}`);
      return '';
    }
  }

  private validateContent(content: Record<string, unknown>): JSONContent {
    if (!content || typeof content !== 'object' || Array.isArray(content)) {
      throw new BadRequestException('Invalid template content');
    }

    if (content.type !== 'doc') {
      throw new BadRequestException('Template content must be a document');
    }

    const size = Buffer.byteLength(JSON.stringify(content), 'utf8');
    if (size > TEMPLATE_CONTENT_MAX_BYTES) {
      throw new PayloadTooLargeException('Template content is too large');
    }

    return content as JSONContent;
  }

  private buildAttachmentIdMap(
    content: JSONContent,
    templateAttachmentIds: string[],
  ): Map<string, string> {
    const owned = new Set(templateAttachmentIds);
    const idMap = new Map<string, string>();

    for (const attachmentId of collectTemplateAttachmentIds(content)) {
      // Anything the template does not own (a link to a page attachment, or an
      // image the template only references) stays untouched.
      if (owned.has(attachmentId)) {
        idMap.set(attachmentId, uuid7());
      }
    }

    return idMap;
  }

  private async copyAttachmentsForPage(
    template: Template,
    content: JSONContent,
    page: Page,
    userId: string,
  ): Promise<JSONContent> {
    const templateAttachments = await this.attachmentRepo.findByTemplateId(
      template.id,
    );

    if (templateAttachments.length === 0) {
      return content;
    }

    const idMap = this.buildAttachmentIdMap(
      content,
      templateAttachments.map((attachment) => attachment.id),
    );

    if (idMap.size === 0) {
      return content;
    }

    const referenced = templateAttachments.filter((attachment) =>
      idMap.has(attachment.id),
    );

    await this.attachmentService.copyAttachmentsToPage(
      referenced,
      idMap,
      { id: page.id, spaceId: page.spaceId },
      userId,
    );

    return remapTemplateAttachmentIds(content, idMap);
  }
}
