import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { UserRepo } from '@docmost/db/repos/user/user.repo';
import { WorkspaceRepo } from '@docmost/db/repos/workspace/workspace.repo';
import { ApiKeyRepo } from '@docmost/db/repos/api-key/api-key.repo';
import { ApiKey, User, Workspace } from '@docmost/db/types/entity.types';
import { TokenService } from '../auth/services/token.service';
import { JwtApiKeyPayload } from '../auth/dto/jwt-payload';
import { UserRole } from '../../common/helpers/types/permission';
import { isUserDisabled } from '../../common/helpers';
import {
  AUDIT_SERVICE,
  IAuditService,
} from '../../integrations/audit/audit.service';
import {
  AuditEvent,
  AuditResource,
} from '../../common/events/audit-events';
import {
  CreateApiKeyDto,
  ListApiKeysDto,
  UpdateApiKeyDto,
} from './dto/api-key.dto';

const MAX_API_KEY_LIFETIME_DAYS = 3 * 365;

@Injectable()
export class ApiKeyService {
  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly apiKeyRepo: ApiKeyRepo,
    private readonly userRepo: UserRepo,
    private readonly workspaceRepo: WorkspaceRepo,
    private readonly tokenService: TokenService,
    @Inject(AUDIT_SERVICE) private readonly auditService: IAuditService,
  ) {}

  /**
   * Validates an API key bearer token. Called from the JWT strategy, so it has
   * to return the same principal shape as a normal user session.
   */
  async validateApiKey(payload: JwtApiKeyPayload) {
    const apiKey = await this.apiKeyRepo.findActiveById(payload.apiKeyId);
    if (
      !apiKey ||
      apiKey.workspaceId !== payload.workspaceId ||
      apiKey.creatorId !== payload.sub
    ) {
      throw new UnauthorizedException('Invalid API key');
    }

    if (apiKey.expiresAt && new Date(apiKey.expiresAt) <= new Date()) {
      throw new UnauthorizedException('API key expired');
    }

    const user = await this.userRepo.findById(payload.sub, payload.workspaceId);
    if (!user || isUserDisabled(user)) {
      throw new UnauthorizedException();
    }

    const workspace = await this.workspaceRepo.findById(payload.workspaceId);
    if (!workspace) {
      throw new UnauthorizedException();
    }

    this.apiKeyRepo
      .touchLastUsed(apiKey.id)
      .catch(() => undefined);

    return {
      user,
      workspace,
      apiKey: {
        id: apiKey.id,
        scopes: normalizeScopes(apiKey.scopes),
      },
    };
  }

  async getApiKeys(
    user: User,
    workspace: Workspace,
    dto: ListApiKeysDto,
  ): Promise<{ items: any[]; meta: any }> {
    const isAdmin = this.isAdmin(user);
    if (dto.adminView && !isAdmin) {
      throw new ForbiddenException();
    }

    const creatorId = dto.adminView ? null : user.id;
    const result = await this.apiKeyRepo.findList(
      workspace.id,
      creatorId,
      dto,
    );

    return {
      items: result.items.map((item) => ({
        ...item,
        scopes: normalizeScopes(item.scopes),
      })),
      meta: result.meta,
    };
  }

  async createApiKey(
    user: User,
    workspace: Workspace,
    dto: CreateApiKeyDto,
  ): Promise<any> {
    const isAdmin = this.isAdmin(user);
    const settings = (workspace.settings ?? {}) as {
      api?: { restrictToAdmins?: boolean };
    };
    if (!isAdmin && settings.api?.restrictToAdmins === true) {
      throw new ForbiddenException(
        'API key creation is restricted to workspace admins',
      );
    }

    const name = (dto.name ?? '').trim();
    if (!name) {
      throw new BadRequestException('Name is required');
    }

    const expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : null;
    if (expiresAt && Number.isNaN(expiresAt.getTime())) {
      throw new BadRequestException('Invalid expiration date');
    }

    const now = Date.now();
    if (expiresAt && expiresAt.getTime() <= now) {
      throw new BadRequestException('Expiration date must be in the future');
    }

    if (
      expiresAt &&
      expiresAt.getTime() - now >
        MAX_API_KEY_LIFETIME_DAYS * 24 * 60 * 60 * 1000
    ) {
      throw new BadRequestException('API key expiration is too far in the future');
    }

    const scopes = normalizeScopes(dto.scopes);

    const apiKey = await this.apiKeyRepo.insert({
      name,
      creatorId: user.id,
      workspaceId: workspace.id,
      expiresAt,
      scopes,
    });

    const expiresInSeconds = expiresAt
      ? Math.max(1, Math.floor((expiresAt.getTime() - now) / 1000))
      : MAX_API_KEY_LIFETIME_DAYS * 24 * 60 * 60;

    const token = await this.tokenService.generateApiToken({
      apiKeyId: apiKey.id,
      user,
      workspaceId: workspace.id,
      expiresIn: expiresInSeconds,
    });

    this.auditService.log({
      event: AuditEvent.API_KEY_CREATED,
      resourceType: AuditResource.API_KEY,
      resourceId: apiKey.id,
      metadata: {
        name: apiKey.name,
        scopes,
        expiresAt: apiKey.expiresAt,
      },
    });

    return {
      ...apiKey,
      scopes,
      token,
      creator: {
        id: user.id,
        name: user.name,
        email: user.email,
        avatarUrl: user.avatarUrl,
      },
    };
  }

  async updateApiKey(
    user: User,
    workspace: Workspace,
    dto: UpdateApiKeyDto,
  ): Promise<ApiKey> {
    const apiKey = await this.getManageableApiKey(
      dto.apiKeyId,
      user,
      workspace.id,
    );

    const name = (dto.name ?? '').trim();
    if (!name) {
      throw new BadRequestException('Name is required');
    }

    const updated = await this.apiKeyRepo.updateName(apiKey.id, name);

    this.auditService.log({
      event: AuditEvent.API_KEY_UPDATED,
      resourceType: AuditResource.API_KEY,
      resourceId: apiKey.id,
      changes: {
        before: { name: apiKey.name },
        after: { name },
      },
    });

    return updated;
  }

  async revokeApiKey(
    user: User,
    workspace: Workspace,
    apiKeyId: string,
  ): Promise<void> {
    const apiKey = await this.getManageableApiKey(
      apiKeyId,
      user,
      workspace.id,
    );

    await this.apiKeyRepo.softDelete(apiKey.id);

    this.auditService.log({
      event: AuditEvent.API_KEY_DELETED,
      resourceType: AuditResource.API_KEY,
      resourceId: apiKey.id,
      changes: {
        before: { name: apiKey.name },
      },
    });
  }

  private async getManageableApiKey(
    apiKeyId: string,
    user: User,
    workspaceId: string,
  ): Promise<ApiKey> {
    const apiKey = await this.apiKeyRepo.findActiveById(apiKeyId);
    if (!apiKey || apiKey.workspaceId !== workspaceId) {
      throw new NotFoundException('API key not found');
    }

    if (apiKey.creatorId !== user.id && !this.isAdmin(user)) {
      throw new ForbiddenException();
    }

    return apiKey;
  }

  private isAdmin(user: User): boolean {
    return user.role === UserRole.OWNER || user.role === UserRole.ADMIN;
  }
}

function normalizeScopes(scopes: unknown): string[] {
  if (!Array.isArray(scopes) || scopes.length === 0) {
    return ['read', 'write'];
  }

  return [...new Set(scopes.filter((scope) => scope === 'read' || scope === 'write'))];
}
