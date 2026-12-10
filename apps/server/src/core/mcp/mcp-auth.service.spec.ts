import { ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { McpAuthService } from './mcp-auth.service';

const request = (authorization?: string) =>
  ({ headers: authorization ? { authorization } : {} }) as any;

function createService(settings: Record<string, any> = { ai: { mcp: true } }) {
  const tokenService = {
    verifyJwt: jest.fn().mockResolvedValue({
      sub: 'user-1',
      workspaceId: 'ws-1',
      apiKeyId: 'key-1',
      type: 'api_key',
    }),
  };
  const apiKeyService = {
    validateApiKey: jest.fn().mockResolvedValue({
      user: { id: 'user-1' },
      workspace: { id: 'ws-1', settings },
      apiKey: { id: 'key-1', scopes: ['read'] },
    }),
  };

  return {
    service: new McpAuthService(tokenService as any, apiKeyService as any),
    tokenService,
    apiKeyService,
  };
}

describe('McpAuthService', () => {
  it('rejects a request without a bearer token', async () => {
    const { service } = createService();
    await expect(service.authenticate(request())).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('rejects a token that is not an API key', async () => {
    const { service, tokenService } = createService();
    tokenService.verifyJwt.mockRejectedValue(new Error('bad token'));

    await expect(
      service.authenticate(request('Bearer not-a-key')),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rejects when MCP is disabled for the workspace', async () => {
    const { service } = createService({ ai: { mcp: false } });
    await expect(
      service.authenticate(request('Bearer token')),
    ).rejects.toThrow(NotFoundException);
  });

  it('rejects API keys when the workspace enforces OAuth', async () => {
    const { service } = createService({ ai: { mcp: true, enforceMcpOauth: true } });
    await expect(
      service.authenticate(request('Bearer token')),
    ).rejects.toThrow(ForbiddenException);
  });

  it('returns the principal for a valid API key', async () => {
    const { service } = createService();
    const principal = await service.authenticate(request('Bearer token'));

    expect(principal.user.id).toBe('user-1');
    expect(principal.workspace.id).toBe('ws-1');
    expect(principal.apiKeyId).toBe('key-1');
    expect(principal.scopes).toEqual(['read']);
  });
});
