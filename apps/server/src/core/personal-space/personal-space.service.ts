import { ForbiddenException, Injectable } from '@nestjs/common';
import slugify from '@sindresorhus/slugify';
import { SpaceRepo } from '@docmost/db/repos/space/space.repo';
import { Space, User, Workspace } from '@docmost/db/types/entity.types';
import { SpaceService } from '../space/services/space.service';

@Injectable()
export class PersonalSpaceService {
  constructor(
    private readonly spaceRepo: SpaceRepo,
    private readonly spaceService: SpaceService,
  ) {}

  async getPersonalSpace(
    userId: string,
    workspaceId: string,
  ): Promise<Space | null> {
    const space = await this.spaceRepo.findPersonalSpace(userId, workspaceId);
    return space ?? null;
  }

  async createPersonalSpace(
    user: User,
    workspace: Workspace,
    name?: string,
  ): Promise<Space> {
    const settings = (workspace.settings ?? {}) as {
      spaces?: { allowPersonal?: boolean };
    };
    if (settings.spaces?.allowPersonal !== true) {
      throw new ForbiddenException('Personal spaces are not enabled');
    }

    const existing = await this.spaceRepo.findPersonalSpace(
      user.id,
      workspace.id,
    );
    if (existing) {
      return existing;
    }

    const spaceName = (name ?? '').trim() || this.defaultSpaceName(user);
    const slug = await this.uniqueSlug(spaceName, workspace.id);

    return this.spaceService.createSpace(
      user,
      workspace.id,
      { name: spaceName, slug },
      undefined,
      { isPersonal: true },
    );
  }

  private defaultSpaceName(user: User): string {
    const firstName = (user.name ?? '').trim().split(/\s+/)[0];
    return firstName ? `${firstName}'s space` : 'Personal space';
  }

  private async uniqueSlug(
    name: string,
    workspaceId: string,
  ): Promise<string> {
    const base =
      slugify(name, { lowercase: true }).slice(0, 90) ||
      `personal-space-${Date.now().toString(36)}`;

    let candidate = base;
    let suffix = 2;
    // Space slugs are workspace-scoped and must stay unique.
    while (await this.spaceRepo.slugExists(candidate, workspaceId)) {
      candidate = `${base}-${suffix}`;
      suffix += 1;
    }

    return candidate;
  }
}
