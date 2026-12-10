import { UserRole } from '../../common/helpers/types/permission';
import { ApiKeyService } from './api-key.service';

const workspace = (settings: Record<string, any> = {}) =>
  ({ id: 'ws-1', settings }) as any;

const user = (role: string = UserRole.MEMBER) =>
  ({
    id: 'user-1',
    name: 'Smoke Member',
    email: 'member@selfdc.test',
    avatarUrl: null,
    role,
    workspaceId: 'ws-1',
  }) as any;

const apiKey = (overrides: Record<string, any> = {}) =>
  ({
    id: 'key-1',
    creatorId: 'user-1',
    workspaceId: 'ws-1',
    name: 'smoke',
    scopes: ['read'],
    expiresAt: null,
    deletedAt: null,
    ...overrides,
  }) as any;

function createService(overrides: Record<string, any> = {}) {
  const repo = {
    findActiveById: jest.fn(),
    insert: jest.fn(),
    touchLastUsed: jest.fn().mockResolvedValue(undefined),
    findList: jest.fn(),
    updateName: jest.fn(),
    softDelete: jest.fn(),
    ...overrides.repo,
  };
  const userRepo = { findById: jest.fn().mockResolvedValue(user()), ...overrides.userRepo };
  const workspaceRepo = { findById: jest.fn().mockResolvedValue(workspace()), ...overrides.workspaceRepo };
  const tokenService = { generateApiToken: jest.fn().mockResolvedValue('token'), ...overrides.tokenService };
  const auditService = { log: jest.fn(), ...overrides.auditService };

  return {
    service: new ApiKeyService(
      {} as any,
      repo as any,
      userRepo as any,
      workspaceRepo as any,
      tokenService as any,
      auditService as any,
    ),
    repo,
    userRepo,
    workspaceRepo,
    tokenService,
    auditService,
  };
}

describe('ApiKeyService.createApiKey', () => {
  it('defaults to read and write scopes and returns the token once', async () => {
    const { service, repo, tokenService, auditService } = createService();
    repo.insert.mockResolvedValue(apiKey({ scopes: [] }));

    const result = await service.createApiKey(user(UserRole.OWNER), workspace(), {
      name: 'release',
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    });

    expect(repo.insert).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'release', scopes: ['read', 'write'] }),
    );
    expect(tokenService.generateApiToken).toHaveBeenCalledWith(
      expect.objectContaining({ apiKeyId: 'key-1', workspaceId: 'ws-1' }),
    );
    expect(result.token).toBe('token');
    expect(result.scopes).toEqual(['read', 'write']);
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'api_key.created' }),
    );
  });

  it('rejects members when the workspace restricts API keys to admins', async () => {
    const { service, repo } = createService();

    await expect(
      service.createApiKey(user(UserRole.MEMBER), workspace({ api: { restrictToAdmins: true } }), {
        name: 'nope',
      }),
    ).rejects.toThrow(/restricted to workspace admins/i);
    expect(repo.insert).not.toHaveBeenCalled();
  });

  it('rejects an expiration date in the past', async () => {
    const { service } = createService();
    await expect(
      service.createApiKey(user(UserRole.OWNER), workspace(), {
        name: 'past',
        expiresAt: new Date(Date.now() - 60_000).toISOString(),
      }),
    ).rejects.toThrow(/future/i);
  });
});

describe('ApiKeyService.validateApiKey', () => {
  it('returns the principal for a valid key', async () => {
    const { service, repo } = createService();
    repo.findActiveById.mockResolvedValue(apiKey());

    const principal = await service.validateApiKey({
      sub: 'user-1',
      workspaceId: 'ws-1',
      apiKeyId: 'key-1',
      type: 'api_key',
    });

    expect(principal.user.id).toBe('user-1');
    expect(principal.workspace.id).toBe('ws-1');
    expect(principal.apiKey).toEqual({ id: 'key-1', scopes: ['read'] });
    expect(repo.touchLastUsed).toHaveBeenCalledWith('key-1');
  });

  it('rejects an expired key', async () => {
    const { service, repo } = createService();
    repo.findActiveById.mockResolvedValue(
      apiKey({ expiresAt: new Date(Date.now() - 60_000) }),
    );

    await expect(
      service.validateApiKey({
        sub: 'user-1',
        workspaceId: 'ws-1',
        apiKeyId: 'key-1',
        type: 'api_key',
      }),
    ).rejects.toThrow(/expired/i);
  });

  it('rejects a key from another workspace', async () => {
    const { service, repo } = createService();
    repo.findActiveById.mockResolvedValue(apiKey({ workspaceId: 'ws-2' }));

    await expect(
      service.validateApiKey({
        sub: 'user-1',
        workspaceId: 'ws-1',
        apiKeyId: 'key-1',
        type: 'api_key',
      }),
    ).rejects.toThrow(/Invalid API key/i);
  });
});

describe('ApiKeyService.revokeApiKey', () => {
  it('forbids members from revoking another user key', async () => {
    const { service, repo } = createService();
    repo.findActiveById.mockResolvedValue(apiKey({ creatorId: 'other-user' }));

    await expect(
      service.revokeApiKey(user(UserRole.MEMBER), workspace(), 'key-1'),
    ).rejects.toThrow(/Forbidden/i);
    expect(repo.softDelete).not.toHaveBeenCalled();
  });
});
