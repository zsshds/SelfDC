import { AuditService } from './audit.service';

function createDb(retentionDays?: number) {
  return {
    selectFrom: jest.fn(() => ({
      select: jest.fn(() => ({
        where: jest.fn(() => ({
          executeTakeFirst: jest
            .fn()
            .mockResolvedValue(
              retentionDays === undefined ? undefined : { auditRetentionDays: retentionDays },
            ),
        })),
      })),
    })),
    updateTable: jest.fn(() => ({
      set: jest.fn(() => ({
        where: jest.fn(() => ({ execute: jest.fn().mockResolvedValue(undefined) })),
      })),
    })),
  } as any;
}

function createRepo(overrides: Record<string, any> = {}) {
  return {
    findLogs: jest.fn().mockResolvedValue({ items: [], meta: { limit: 20 } }),
    findUsersByIds: jest.fn().mockResolvedValue([]),
    findPagesByIds: jest.fn().mockResolvedValue([]),
    findSpacesByIds: jest.fn().mockResolvedValue([]),
    findGroupsByIds: jest.fn().mockResolvedValue([]),
    findAnnouncementsByIds: jest.fn().mockResolvedValue([]),
    findTemplatesByIds: jest.fn().mockResolvedValue([]),
    findApiKeysByIds: jest.fn().mockResolvedValue([]),
    ...overrides,
  } as any;
}

describe('AuditService', () => {
  it('defaults to the 365 day retention window', async () => {
    const service = new AuditService(createDb(), createRepo());
    await expect(service.getRetention('ws-1')).resolves.toEqual({ retentionDays: 365 });
  });

  it('returns the stored retention window and updates it', async () => {
    const db = createDb(90);
    const service = new AuditService(db, createRepo());

    await expect(service.getRetention('ws-1')).resolves.toEqual({ retentionDays: 90 });
    await expect(service.updateRetention('ws-1', 30)).resolves.toEqual({ retentionDays: 30 });
    expect(db.updateTable).toHaveBeenCalledWith('workspaces');
  });

  it('resolves actors, resources and the context page from metadata', async () => {
    const repo = createRepo({
      findLogs: jest.fn().mockResolvedValue({
        items: [
          {
            id: 'audit-1',
            actorId: 'user-1',
            actorType: 'user',
            event: 'page.restricted',
            resourceType: 'page',
            resourceId: 'page-1',
            spaceId: 'space-1',
            metadata: { pageId: 'page-2' },
          },
        ],
        meta: { limit: 20 },
      }),
      findUsersByIds: jest.fn().mockResolvedValue([
        { id: 'user-1', name: 'Owner', email: 'owner@selfdc.test', avatarUrl: null },
      ]),
      findPagesByIds: jest
        .fn()
        .mockResolvedValueOnce([
          { id: 'page-1', title: 'Restricted page', slugId: 'abc' },
        ])
        .mockResolvedValueOnce([
          { id: 'page-2', title: 'Context page', slugId: 'def' },
        ]),
    });
    const service = new AuditService(createDb(365), repo);

    const result = await service.getLogs('ws-1', { limit: 20 } as any);

    expect(result.items[0].actor).toEqual({
      id: 'user-1',
      name: 'Owner',
      email: 'owner@selfdc.test',
      avatarUrl: null,
    });
    expect(result.items[0].resource).toEqual({
      id: 'page-1',
      name: 'Restricted page',
      slugId: 'abc',
    });
    expect(result.items[0].contextPage).toEqual({
      id: 'page-2',
      name: 'Context page',
    });
  });

  it('does not resolve references when there are no rows', async () => {
    const repo = createRepo();
    const service = new AuditService(createDb(365), repo);

    await expect(service.getLogs('ws-1', { limit: 20 } as any)).resolves.toEqual({
      items: [],
      meta: { limit: 20 },
    });
    expect(repo.findUsersByIds).not.toHaveBeenCalled();
  });
});
