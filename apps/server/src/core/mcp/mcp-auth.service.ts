import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtApiKeyPayload, JwtType } from '../auth/dto/jwt-payload';
import { TokenService } from '../auth/services/token.service';
import { ApiKeyService } from '../api-key/api-key.service';
import { User, Workspace } from '@docmost/db/types/entity.types';
import { extractBearerTokenFromHeader } from '../../common/helpers';
import { FastifyRequest } from 'fastify';

export type McpPrincipal = {
  user: User;
  workspace: Workspace;
  apiKeyId: string;
  scopes: string[];
};

@Injectable()
export class McpAuthService {
  constructor(
    private readonly tokenService: TokenService,
    private readonly apiKeyService: ApiKeyService,
  ) {}

  /**
   * Resolves an MCP bearer token to a workspace principal. MCP only accepts
   * API keys (interactive session cookies are not part of the protocol).
   */
  async authenticate(request: FastifyRequest): Promise<McpPrincipal> {
    const token = extractBearerTokenFromHeader(request);
    if (!token) {
      throw new UnauthorizedException('Missing bearer token');
    }

    let payload: JwtApiKeyPayload;
    try {
      payload = (await this.tokenService.verifyJwt(
        token,
        JwtType.API_KEY,
      )) as JwtApiKeyPayload;
    } catch {
      throw new UnauthorizedException('Invalid API key');
    }

    const principal = await this.apiKeyService.validateApiKey(payload);
    const settings = (principal.workspace.settings ?? {}) as {
      ai?: { mcp?: boolean; enforceMcpOauth?: boolean };
    };

    if (!settings.ai?.mcp) {
      throw new NotFoundException('MCP is not enabled for this workspace');
    }

    if (settings.ai?.enforceMcpOauth) {
      throw new ForbiddenException(
        'This workspace requires OAuth for MCP connections',
      );
    }

    return {
      user: principal.user,
      workspace: principal.workspace,
      apiKeyId: principal.apiKey.id,
      scopes: principal.apiKey.scopes,
    };
  }
}
