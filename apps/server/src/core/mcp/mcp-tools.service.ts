import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import slugify from '@sindresorhus/slugify';
import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod/v4';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { PageRepo } from '@docmost/db/repos/page/page.repo';
import { PagePermissionRepo } from '@docmost/db/repos/page/page-permission.repo';
import { SpaceRepo } from '@docmost/db/repos/space/space.repo';
import { SpaceMemberRepo } from '@docmost/db/repos/space/space-member.repo';
import { PaginationOptions } from '@docmost/db/pagination/pagination-options';
import { Page, User, Workspace } from '@docmost/db/types/entity.types';
import { jsonToHtml, jsonToMarkdown } from '../../collaboration/collaboration.util';
import SpaceAbilityFactory from '../casl/abilities/space-ability.factory';
import WorkspaceAbilityFactory from '../casl/abilities/workspace-ability.factory';
import {
  SpaceCaslAction,
  SpaceCaslSubject,
} from '../casl/interfaces/space-ability.type';
import {
  WorkspaceCaslAction,
  WorkspaceCaslSubject,
} from '../casl/interfaces/workspace-ability.type';
import { PageAccessService } from '../page/page-access/page-access.service';
import { PageService } from '../page/services/page.service';
import { SpaceService } from '../space/services/space.service';
import { SearchService } from '../search/search.service';
import { CommentService } from '../comment/comment.service';
import { TemplateService } from '../template/services/template.service';
import { McpPrincipal } from './mcp-auth.service';

const pageIdSchema = z.string().min(1).describe('Page id (UUID)');
const spaceIdSchema = z.string().min(1).describe('Space id (UUID)');
const limitSchema = z
  .number()
  .int()
  .min(1)
  .max(50)
  .optional()
  .describe('Maximum number of items to return (1-50)');
const cursorSchema = z.string().optional().describe('Pagination cursor');

const contentSchema = z
  .union([z.string(), z.record(z.string(), z.unknown())])
  .optional()
  .describe(
    'Page content. A string is interpreted using `format`; an object is TipTap JSON.',
  );
const formatSchema = z
  .enum(['json', 'markdown', 'html'])
  .optional()
  .describe('Content format, defaults to json');

function textResult(data: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: typeof data === 'string' ? data : JSON.stringify(data, null, 2),
      },
    ],
  };
}

function errorResult(error: unknown) {
  const message =
    error instanceof Error ? error.message : 'Unexpected MCP tool error';
  return {
    isError: true,
    content: [{ type: 'text' as const, text: message }],
  };
}

function pagination(limit?: number, cursor?: string): PaginationOptions {
  return {
    limit: Math.min(Math.max(limit ?? 20, 1), 50),
    cursor,
  } as PaginationOptions;
}

function commentContent(input: string): string {
  try {
    const parsed = JSON.parse(input);
    if (parsed?.type === 'doc') {
      return JSON.stringify(parsed);
    }
  } catch {
    // plain text is wrapped below
  }

  return JSON.stringify({
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: input ? [{ type: 'text', text: input }] : [],
      },
    ],
  });
}

@Injectable()
export class McpToolsService {
  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly pageRepo: PageRepo,
    private readonly pagePermissionRepo: PagePermissionRepo,
    private readonly spaceRepo: SpaceRepo,
    private readonly spaceMemberRepo: SpaceMemberRepo,
    private readonly pageService: PageService,
    private readonly pageAccessService: PageAccessService,
    private readonly spaceService: SpaceService,
    private readonly spaceAbility: SpaceAbilityFactory,
    private readonly workspaceAbility: WorkspaceAbilityFactory,
    private readonly searchService: SearchService,
    private readonly commentService: CommentService,
    private readonly templateService: TemplateService,
  ) {}

  buildServer(principal: McpPrincipal): McpServer {
    const { user, workspace, scopes } = principal;
    const canWrite = scopes.includes('write');
    const server = new McpServer({ name: 'SelfDC', version: '1.0.0' });

    const register = (
      name: string,
      config: {
        title: string;
        description: string;
        inputSchema?: any;
        readOnly?: boolean;
      },
      handler: (args: any) => Promise<unknown>,
    ) => {
      server.registerTool(
        name,
        {
          title: config.title,
          description: config.description,
          inputSchema: config.inputSchema,
          annotations: {
            readOnlyHint: config.readOnly === true,
            destructiveHint: false,
            openWorldHint: false,
          },
        } as any,
        (async (args: any) => {
          try {
            return textResult(await handler(args ?? {}));
          } catch (error) {
            return errorResult(error);
          }
        }) as any,
      );
    };

    // ----------------------------------------------------------------- reads
    register(
      'get_current_user',
      {
        title: 'Get current user',
        description: 'Return the authenticated user and workspace.',
        readOnly: true,
      },
      async () => ({
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
        },
        workspace: {
          id: workspace.id,
          name: workspace.name,
        },
      }),
    );

    register(
      'list_workspace_members',
      {
        title: 'List workspace members',
        description: 'List members of the current workspace.',
        readOnly: true,
        inputSchema: z.object({
          query: z.string().optional(),
          limit: limitSchema,
        }),
      },
      async ({ query, limit }) => {
        let q = this.db
          .selectFrom('users')
          .select(['id', 'name', 'email', 'role', 'deactivatedAt'])
          .where('workspaceId', '=', workspace.id)
          .where('deletedAt', 'is', null)
          .orderBy('name', 'asc')
          .limit(Math.min(Math.max(limit ?? 50, 1), 100));

        if (query) {
          q = q.where((eb) =>
            eb.or([
              eb('email', 'ilike', `%${query}%`),
              eb('name', 'ilike', `%${query}%`),
            ]),
          );
        }

        return { items: await q.execute() };
      },
    );

    register(
      'search_pages',
      {
        title: 'Search pages',
        description: 'Full-text search for pages the caller can access.',
        readOnly: true,
        inputSchema: z.object({
          query: z.string().min(1),
          spaceId: spaceIdSchema.optional(),
          limit: limitSchema,
        }),
      },
      async ({ query, spaceId, limit }) => {
        if (spaceId) {
          await this.requireSpaceAccess(user, spaceId, 'read');
        }

        const result = await this.searchService.searchPage(
          { query, spaceId },
          { userId: user.id, workspaceId: workspace.id },
        );

        return { items: result.items.slice(0, Math.min(limit ?? 20, 50)) };
      },
    );

    register(
      'get_page',
      {
        title: 'Get page',
        description: 'Load a page and its content.',
        readOnly: true,
        inputSchema: z.object({
          pageId: pageIdSchema,
          format: formatSchema,
        }),
      },
      async ({ pageId, format }) => {
        const page = await this.loadPage(pageId, true);
        await this.pageAccessService.validateCanView(page, user);
        const output = format === 'markdown'
          ? jsonToMarkdown(page.content)
          : format === 'html'
            ? jsonToHtml(page.content)
            : page.content;

        return {
          id: page.id,
          slugId: page.slugId,
          title: page.title,
          icon: page.icon,
          spaceId: page.spaceId,
          parentPageId: page.parentPageId,
          updatedAt: page.updatedAt,
          content: output,
        };
      },
    );

    register(
      'list_pages',
      {
        title: 'List pages',
        description: 'List root pages or children of a page in a space.',
        readOnly: true,
        inputSchema: z.object({
          spaceId: spaceIdSchema,
          parentPageId: pageIdSchema.optional(),
          limit: limitSchema,
          cursor: cursorSchema,
        }),
      },
      async ({ spaceId, parentPageId, limit, cursor }) => {
        const ability = await this.requireSpaceAccess(user, spaceId, 'read');
        if (parentPageId) {
          const parent = await this.loadPage(parentPageId);
          if (parent.spaceId !== spaceId) {
            throw new NotFoundException('Parent page not found in this space');
          }
          await this.pageAccessService.validateCanView(parent, user);
        }

        return this.pageService.getSidebarPages(
          spaceId,
          pagination(limit, cursor),
          parentPageId,
          user.id,
          ability.can(SpaceCaslAction.Edit, SpaceCaslSubject.Page),
        );
      },
    );

    register(
      'list_child_pages',
      {
        title: 'List child pages',
        description: 'List the direct children of a page.',
        readOnly: true,
        inputSchema: z.object({
          pageId: pageIdSchema,
          limit: limitSchema,
          cursor: cursorSchema,
        }),
      },
      async ({ pageId, limit, cursor }) => {
        const page = await this.loadPage(pageId);
        await this.pageAccessService.validateCanView(page, user);
        const ability = await this.spaceAbility.createForUser(
          user,
          page.spaceId,
        );

        return this.pageService.getSidebarPages(
          page.spaceId,
          pagination(limit, cursor),
          page.id,
          user.id,
          ability.can(SpaceCaslAction.Edit, SpaceCaslSubject.Page),
        );
      },
    );

    register(
      'get_space',
      {
        title: 'Get space',
        description: 'Load a space the caller can access.',
        readOnly: true,
        inputSchema: z.object({ spaceId: spaceIdSchema }),
      },
      async ({ spaceId }) => {
        await this.requireSpaceAccess(user, spaceId, 'read');
        return this.spaceService.getSpaceInfo(spaceId, workspace.id);
      },
    );

    register(
      'list_spaces',
      {
        title: 'List spaces',
        description: 'List spaces the caller is a member of.',
        readOnly: true,
        inputSchema: z.object({
          query: z.string().optional(),
          limit: limitSchema,
          cursor: cursorSchema,
        }),
      },
      async ({ query, limit, cursor }) => {
        return this.spaceMemberRepo.getUserSpaces(
          user.id,
          { ...pagination(limit, cursor), query },
          { status: 'all' },
        );
      },
    );

    register(
      'get_comments',
      {
        title: 'Get comments',
        description: 'List comments on a page.',
        readOnly: true,
        inputSchema: z.object({
          pageId: pageIdSchema,
          limit: limitSchema,
          cursor: cursorSchema,
        }),
      },
      async ({ pageId, limit, cursor }) => {
        const page = await this.loadPage(pageId);
        await this.pageAccessService.validateCanView(page, user);
        return this.commentService.findByPageId(
          pageId,
          pagination(limit, cursor),
        );
      },
    );

    register(
      'list_templates',
      {
        title: 'List templates',
        description: 'List templates the caller can read.',
        readOnly: true,
        inputSchema: z.object({
          spaceId: spaceIdSchema.optional(),
          limit: limitSchema,
          cursor: cursorSchema,
          query: z.string().optional(),
        }),
      },
      async ({ spaceId, limit, cursor, query }) => {
        return this.templateService.getTemplates(user, workspace, {
          spaceId,
          limit: Math.min(Math.max(limit ?? 20, 1), 50),
          cursor,
          query,
        } as any);
      },
    );

    register(
      'get_template',
      {
        title: 'Get template',
        description: 'Load a template and its content.',
        readOnly: true,
        inputSchema: z.object({
          templateId: z.string().min(1),
        }),
      },
      async ({ templateId }) => {
        return this.templateService.getTemplate(templateId, user, workspace);
      },
    );

    register(
      'search_attachments',
      {
        title: 'Search attachments',
        description: 'Search file attachments on pages the caller can access.',
        readOnly: true,
        inputSchema: z.object({
          query: z.string().min(1),
          pageId: pageIdSchema.optional(),
          limit: limitSchema,
        }),
      },
      async ({ query, pageId, limit }) => {
        const pageLimit = Math.min(Math.max(limit ?? 20, 1), 50);

        if (pageId) {
          const page = await this.loadPage(pageId);
          await this.pageAccessService.validateCanView(page, user);
        }

        const rows = await this.db
          .selectFrom('attachments')
          .innerJoin('pages', 'pages.id', 'attachments.pageId')
          .select([
            'attachments.id',
            'attachments.fileName',
            'attachments.fileExt',
            'attachments.fileSize',
            'attachments.pageId',
            'attachments.createdAt',
            'pages.title as pageTitle',
            'pages.slugId as pageSlugId',
            'pages.spaceId',
          ])
          .where('attachments.workspaceId', '=', workspace.id)
          .where('attachments.deletedAt', 'is', null)
          .where('pages.deletedAt', 'is', null)
          .where('attachments.fileName', 'ilike', `%${query}%`)
          .$if(!!pageId, (qb) => qb.where('attachments.pageId', '=', pageId))
          .limit(pageLimit * 3)
          .execute();

        const accessibleIds = await this.pagePermissionRepo.filterAccessiblePageIds({
          pageIds: [...new Set(rows.map((row) => row.pageId))],
          userId: user.id,
        });
        const accessible = new Set(accessibleIds);

        return {
          items: rows
            .filter((row) => accessible.has(row.pageId))
            .slice(0, pageLimit),
        };
      },
    );

    if (!canWrite) {
      return server;
    }

    // ---------------------------------------------------------------- writes
    register(
      'create_page',
      {
        title: 'Create page',
        description: 'Create a page in a space.',
        inputSchema: z.object({
          spaceId: spaceIdSchema,
          title: z.string().optional(),
          parentPageId: pageIdSchema.optional(),
          content: contentSchema,
          format: formatSchema,
        }),
      },
      async ({ spaceId, title, parentPageId, content, format }) => {
        if (parentPageId) {
          const parent = await this.loadPage(parentPageId);
          if (parent.spaceId !== spaceId) {
            throw new NotFoundException('Parent page not found in this space');
          }
          await this.pageAccessService.validateCanEdit(parent, user);
        } else {
          const ability = await this.spaceAbility.createForUser(user, spaceId);
          if (ability.cannot(SpaceCaslAction.Create, SpaceCaslSubject.Page)) {
            throw new ForbiddenException();
          }
        }

        const page = await this.pageService.create(user.id, workspace.id, {
          spaceId,
          title,
          parentPageId,
          content,
          format,
        } as any);

        return {
          id: page.id,
          slugId: page.slugId,
          title: page.title,
          spaceId: page.spaceId,
          parentPageId: page.parentPageId,
        };
      },
    );

    register(
      'update_page',
      {
        title: 'Update page',
        description: 'Update a page title, icon or content.',
        inputSchema: z.object({
          pageId: pageIdSchema,
          title: z.string().optional(),
          icon: z.string().optional(),
          content: contentSchema,
          format: formatSchema,
          operation: z.enum(['append', 'prepend', 'replace']).optional(),
        }),
      },
      async ({ pageId, title, icon, content, format, operation }) => {
        const page = await this.loadPage(pageId);
        await this.pageAccessService.validateCanEdit(page, user);

        const updated = await this.pageService.update(
          page,
          {
            pageId,
            title,
            icon,
            content,
            format,
            operation,
          } as any,
          user,
        );

        return {
          id: updated.id,
          slugId: updated.slugId,
          title: updated.title,
          updatedAt: updated.updatedAt,
        };
      },
    );

    register(
      'duplicate_page',
      {
        title: 'Duplicate page',
        description: 'Duplicate a page (and its accessible children).',
        inputSchema: z.object({ pageId: pageIdSchema }),
      },
      async ({ pageId }) => {
        const page = await this.loadPage(pageId);
        await this.pageAccessService.validateCanView(page, user);
        return this.pageService.duplicatePage(page, undefined, user);
      },
    );

    register(
      'copy_page_to_space',
      {
        title: 'Copy page to space',
        description: 'Copy a page and its accessible children into another space.',
        inputSchema: z.object({
          pageId: pageIdSchema,
          spaceId: spaceIdSchema,
        }),
      },
      async ({ pageId, spaceId }) => {
        const page = await this.loadPage(pageId);
        await this.pageAccessService.validateCanView(page, user);

        const abilities = await Promise.all([
          this.spaceAbility.createForUser(user, page.spaceId),
          this.spaceAbility.createForUser(user, spaceId),
        ]);
        if (
          abilities.some((ability) =>
            ability.cannot(SpaceCaslAction.Edit, SpaceCaslSubject.Page),
          )
        ) {
          throw new ForbiddenException();
        }

        return this.pageService.duplicatePage(page, spaceId, user);
      },
    );

    register(
      'move_page',
      {
        title: 'Move page',
        description: 'Move a page under another page or to the root.',
        inputSchema: z.object({
          pageId: pageIdSchema,
          parentPageId: pageIdSchema.nullable().optional(),
          position: z.string().optional(),
        }),
      },
      async ({ pageId, parentPageId, position }) => {
        const page = await this.loadPage(pageId);
        await this.pageAccessService.validateCanEdit(page, user);

        if (parentPageId) {
          const parent = await this.loadPage(parentPageId);
          if (parent.spaceId !== page.spaceId) {
            throw new NotFoundException('Target parent is in another space');
          }
          await this.pageAccessService.validateCanEdit(parent, user);
        }

        const movePosition =
          position ??
          (await this.pageService.nextPagePosition(
            page.spaceId,
            parentPageId ?? undefined,
          ));

        return this.pageService.movePage(
          { pageId, position: movePosition, parentPageId },
          page,
        );
      },
    );

    register(
      'move_page_to_space',
      {
        title: 'Move page to space',
        description: 'Move a page and its accessible children to another space.',
        inputSchema: z.object({
          pageId: pageIdSchema,
          spaceId: spaceIdSchema,
        }),
      },
      async ({ pageId, spaceId }) => {
        const page = await this.loadPage(pageId);
        if (page.spaceId === spaceId) {
          throw new ForbiddenException('Page is already in this space');
        }

        const abilities = await Promise.all([
          this.spaceAbility.createForUser(user, page.spaceId),
          this.spaceAbility.createForUser(user, spaceId),
        ]);
        if (
          abilities.some((ability) =>
            ability.cannot(SpaceCaslAction.Edit, SpaceCaslSubject.Page),
          )
        ) {
          throw new ForbiddenException();
        }

        await this.pageAccessService.validateCanEdit(page, user);
        return this.pageService.movePageToSpace(page, spaceId, user.id);
      },
    );

    register(
      'create_space',
      {
        title: 'Create space',
        description: 'Create a new space (workspace admins only).',
        inputSchema: z.object({
          name: z.string().min(2).max(100),
          description: z.string().optional(),
          slug: z.string().optional(),
        }),
      },
      async ({ name, description, slug }) => {
        const ability = this.workspaceAbility.createForUser(user, workspace);
        if (
          ability.cannot(
            WorkspaceCaslAction.Manage,
            WorkspaceCaslSubject.Space,
          )
        ) {
          throw new ForbiddenException();
        }

        const spaceSlug = await this.uniqueSpaceSlug(
          slug || name,
          workspace.id,
        );

        return this.spaceService.createSpace(user, workspace.id, {
          name,
          description,
          slug: spaceSlug,
        });
      },
    );

    register(
      'update_space',
      {
        title: 'Update space',
        description: 'Update a space name, description or slug.',
        inputSchema: z.object({
          spaceId: spaceIdSchema,
          name: z.string().min(2).max(100).optional(),
          description: z.string().optional(),
          slug: z.string().optional(),
        }),
      },
      async ({ spaceId, name, description, slug }) => {
        const ability = await this.spaceAbility.createForUser(user, spaceId);
        if (
          ability.cannot(
            SpaceCaslAction.Manage,
            SpaceCaslSubject.Settings,
          )
        ) {
          throw new ForbiddenException();
        }

        return this.spaceService.updateSpace(
          { spaceId, name, description, slug } as any,
          workspace.id,
        );
      },
    );

    register(
      'create_comment',
      {
        title: 'Create comment',
        description: 'Create a page comment from plain text or TipTap JSON.',
        inputSchema: z.object({
          pageId: pageIdSchema,
          content: z.string(),
        }),
      },
      async ({ pageId, content }) => {
        const page = await this.loadPage(pageId);
        await this.pageAccessService.validateCanView(page, user);

        return this.commentService.create(
          { page, workspaceId: workspace.id, user },
          { pageId, content: commentContent(content) } as any,
        );
      },
    );

    register(
      'update_comment',
      {
        title: 'Update comment',
        description: 'Edit one of your own comments.',
        inputSchema: z.object({
          commentId: z.string().min(1),
          content: z.string(),
        }),
      },
      async ({ commentId, content }) => {
        const comment = await this.commentService.findById(commentId);
        if (!comment) {
          throw new NotFoundException('Comment not found');
        }

        const page = await this.loadPage(comment.pageId);
        await this.pageAccessService.validateCanView(page, user);

        return this.commentService.update(
          comment,
          { commentId, content: commentContent(content) } as any,
          user,
        );
      },
    );

    return server;
  }

  private async loadPage(pageId: string, includeContent = false): Promise<Page> {
    const page = await this.pageRepo.findById(pageId, { includeContent });
    if (!page || page.deletedAt) {
      throw new NotFoundException('Page not found');
    }
    return page;
  }

  private async requireSpaceAccess(
    user: User,
    spaceId: string,
    level: 'read' | 'edit',
  ) {
    const ability = await this.spaceAbility.createForUser(user, spaceId);
    const action =
      level === 'edit' ? SpaceCaslAction.Edit : SpaceCaslAction.Read;
    if (ability.cannot(action, SpaceCaslSubject.Page)) {
      throw new ForbiddenException();
    }
    return ability;
  }

  private async uniqueSpaceSlug(
    name: string,
    workspaceId: string,
  ): Promise<string> {
    const base =
      slugify(name, { lowercase: true }).slice(0, 90) ||
      `space-${Date.now().toString(36)}`;

    let candidate = base;
    let suffix = 2;
    while (await this.spaceRepo.slugExists(candidate, workspaceId)) {
      candidate = `${base}-${suffix}`;
      suffix += 1;
    }
    return candidate;
  }
}
