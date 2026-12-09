import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { InjectKysely } from 'nestjs-kysely';
import { v7 as uuid7 } from 'uuid';
import { GroupRepo } from '@docmost/db/repos/group/group.repo';
import { PagePermissionRepo } from '@docmost/db/repos/page/page-permission.repo';
import { PageRepo } from '@docmost/db/repos/page/page.repo';
import { Page, User, Workspace } from '@docmost/db/types/entity.types';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { executeTx } from '@docmost/db/utils';
import { SpaceRole } from '../../../common/helpers/types/permission';
import SpaceAbilityFactory from '../../casl/abilities/space-ability.factory';
import { SpaceCaslAction, SpaceCaslSubject } from '../../casl/interfaces/space-ability.type';
import { SpaceMemberService } from '../../space/services/space-member.service';
import { SpaceService } from '../../space/services/space.service';
import { PageAccessService } from '../page-access/page-access.service';
import { PageService } from '../services/page.service';
import { SharedPageCopyService } from './shared-page-copy.service';
import { CreateFromSharedTemplateDto } from './shared-templates.dto';

function catalogSpaceId(settings: Workspace['settings']): string | undefined {
  if (settings && typeof settings === 'object' && 'selfdcTemplateSpaceId' in settings) {
    const id = settings.selfdcTemplateSpaceId;
    if (typeof id === 'string') return id;
  }
}

@Injectable()
export class SharedTemplatesService {
  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly pages: PageService,
    private readonly pageRepo: PageRepo,
    private readonly pageAccess: PageAccessService,
    private readonly pagePermissions: PagePermissionRepo,
    private readonly spaceAbility: SpaceAbilityFactory,
    private readonly spaces: SpaceService,
    private readonly spaceMembers: SpaceMemberService,
    private readonly groups: GroupRepo,
    private readonly copyPage: SharedPageCopyService,
  ) {}

  async publish(user: User, pageId: string) {
    const source = await this.loadPage(user, pageId);
    await this.pageAccess.validateCanView(source, user);
    const catalogId = await this.getOrCreateCatalog(user);
    if (source.spaceId === catalogId || source.isBase) {
      throw new BadRequestException('Select a regular page outside the shared template catalog');
    }
    const { id, title, icon } = await this.copyPage.copy(source, user, catalogId);
    return { id, title, icon };
  }

  async list(user: User) {
    const spaceId = await this.findCatalog(user.workspaceId);
    if (!spaceId) return [];
    const ability = await this.spaceAbility.createForUser(user, spaceId);
    if (ability.cannot(SpaceCaslAction.Read, SpaceCaslSubject.Page)) return [];
    const entries = await this.db.selectFrom('pages').select(['id', 'title', 'icon'])
      .where('workspaceId', '=', user.workspaceId)
      .where('spaceId', '=', spaceId)
      .where('parentPageId', 'is', null)
      .where('deletedAt', 'is', null)
      .orderBy('createdAt', 'desc')
      .execute();
    const accessible = new Set(await this.pagePermissions.filterAccessiblePageIds({
      pageIds: entries.map(({ id }) => id), userId: user.id, spaceId,
    }));
    return entries.filter(({ id }) => accessible.has(id));
  }

  async createPage(user: User, { templateId, spaceId, parentPageId }: CreateFromSharedTemplateDto) {
    const template = await this.loadTemplate(user, templateId);
    await this.pageAccess.validateCanView(template, user);
    if (spaceId === template.spaceId) {
      throw new BadRequestException('Choose a destination outside the shared template catalog');
    }
    if (!(await this.findSpace(spaceId, user.workspaceId))) {
      throw new NotFoundException('Destination space not found');
    }
    if (parentPageId) {
      const parent = await this.loadPage(user, parentPageId);
      if (parent.spaceId !== spaceId) throw new NotFoundException('Parent page not found');
      await this.pageAccess.validateCanEdit(parent, user);
    } else {
      await this.pageAccess.validateCanCreate(spaceId, user);
    }
    return this.copyPage.copy(template, user, spaceId, parentPageId);
  }

  async remove(user: User, id: string): Promise<void> {
    const page = await this.loadTemplate(user, id);
    await this.pages.removePage(page.id, user.id, user.workspaceId);
  }

  private async loadPage(user: User, id: string): Promise<Page> {
    const page = await this.pageRepo.findById(id, { includeContent: true });
    if (!page || page.workspaceId !== user.workspaceId || page.deletedAt) {
      throw new NotFoundException('Page not found');
    }
    return page;
  }

  private async loadTemplate(user: User, id: string): Promise<Page> {
    const spaceId = await this.findCatalog(user.workspaceId);
    const page = await this.loadPage(user, id);
    if (!spaceId || page.spaceId !== spaceId || page.parentPageId || page.isBase) {
      throw new NotFoundException('Shared template not found');
    }
    return page;
  }

  private findSpace(id: string, workspaceId: string, db = this.db) {
    return db.selectFrom('spaces').select('id')
      .where('id', '=', id)
      .where('workspaceId', '=', workspaceId)
      .where('deletedAt', 'is', null)
      .executeTakeFirst();
  }

  private async findCatalog(workspaceId: string): Promise<string | undefined> {
    const workspace = await this.db.selectFrom('workspaces').select('settings')
      .where('id', '=', workspaceId).executeTakeFirstOrThrow();
    const id = catalogSpaceId(workspace.settings);
    if (id && await this.findSpace(id, workspaceId)) return id;
  }

  private async getOrCreateCatalog(user: User): Promise<string> {
    return executeTx(this.db, async (trx) => {
      const workspace = await trx.selectFrom('workspaces').select('settings')
        .where('id', '=', user.workspaceId).forUpdate().executeTakeFirstOrThrow();
      const id = catalogSpaceId(workspace.settings);
      if (id && await this.findSpace(id, user.workspaceId, trx)) return id;

      const everyone = await this.groups.getDefaultGroup(user.workspaceId, trx);
      const space = await this.spaces.createSpace(user, user.workspaceId, {
        name: 'Shared page templates',
        slug: `selfdc-shared-${uuid7()}`,
      }, trx);
      await this.spaceMembers.addGroupToSpace(everyone.id, space.id, SpaceRole.READER, user.workspaceId, trx);
      await trx.updateTable('workspaces').set({
        settings: sql`COALESCE(settings, '{}'::jsonb)
                || jsonb_build_object('selfdcTemplateSpaceId', ${space.id}::text)`,
        updatedAt: new Date(),
      }).where('id', '=', user.workspaceId).execute();
      return space.id;
    });
  }
}
