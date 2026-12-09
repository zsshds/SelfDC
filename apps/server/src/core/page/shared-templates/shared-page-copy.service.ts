import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { v7 as uuid7 } from 'uuid';
import { AttachmentRepo } from '@docmost/db/repos/attachment/attachment.repo';
import { Page, User } from '@docmost/db/types/entity.types';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { executeTx } from '@docmost/db/utils';
import { jsonToNode } from '../../../collaboration/collaboration.util';
import {
  getAttachmentIds,
  getProsemirrorContent,
  removeMarkTypeFromDoc,
  replaceAttachmentIds,
} from '../../../common/helpers/prosemirror/utils';
import { StorageService } from '../../../integrations/storage/storage.service';
import { PageService } from '../services/page.service';

@Injectable()
export class SharedPageCopyService {
  private readonly logger = new Logger(SharedPageCopyService.name);

  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly pages: PageService,
    private readonly attachments: AttachmentRepo,
    private readonly storage: StorageService,
  ) {}

  async copy(source: Page, user: User, spaceId: string, parentPageId?: string): Promise<Page> {
    const content = getProsemirrorContent(source.content);
    const document = removeMarkTypeFromDoc(jsonToNode(content), 'comment').toJSON();
    const ids = getAttachmentIds(document);
    const attachments = ids.length
      ? await this.db.selectFrom('attachments').selectAll()
        .where('workspaceId', '=', user.workspaceId)
        .where('pageId', '=', source.id)
        .where('id', 'in', ids)
        .execute()
      : [];

    // Do not publish a file owned by another page, even if it was embedded here.
    if (attachments.length !== ids.length) {
      throw new BadRequestException('Shared templates may only contain files attached to the source page');
    }

    const idMap = new Map(attachments.map(({ id }) => [id, uuid7()]));
    const stagedPaths: string[] = [];
    try {
      return await executeTx(this.db, async (trx) => {
        const page = await this.pages.create(user.id, user.workspaceId, {
          spaceId,
          parentPageId,
          title: source.title,
          icon: source.icon,
          format: 'json',
          content: replaceAttachmentIds(document, idMap),
        }, trx);

        for (const attachment of attachments) {
          const id = idMap.get(attachment.id);
          const path = attachment.filePath.replace(attachment.id, id);
          if (path === attachment.filePath) {
            throw new BadRequestException('Could not create an independent attachment copy');
          }
          stagedPaths.push(path);
          await this.storage.copy(attachment.filePath, path);
          await this.attachments.insertAttachment({
            id,
            filePath: path,
            fileName: attachment.fileName,
            fileSize: attachment.fileSize,
            mimeType: attachment.mimeType,
            fileExt: attachment.fileExt,
            type: attachment.type,
            diagramType: attachment.diagramType,
            creatorId: user.id,
            workspaceId: user.workspaceId,
            pageId: page.id,
            spaceId,
          }, trx);
        }
        return page;
      });
    } catch (error) {
      for (const path of stagedPaths) {
        try {
          await this.storage.delete(path);
        } catch (cleanupError) {
          this.logger.warn('Failed to remove an incomplete shared-template attachment', cleanupError);
        }
      }
      throw error;
    }
  }
}
