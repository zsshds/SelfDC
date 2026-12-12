import { BadRequestException } from '@nestjs/common';
import {
  MAX_REGISTRATION_KEYS_PER_REQUEST,
  MAX_REGISTRATION_KEY_DAYS,
  RegistrationKeyService,
} from './registration-key.service';

const SECRET = 'a'.repeat(32);

function buildService(secrets: string[]) {
  const environmentService = {
    getSelfRegistrationKeySecrets: jest.fn().mockReturnValue(secrets),
  };
  const auditService = { log: jest.fn().mockResolvedValue(undefined) };

  const service = new RegistrationKeyService(
    environmentService as any,
    auditService as any,
  );

  return { service, auditService };
}

describe('RegistrationKeyService.generate', () => {
  it('refuses to mint keys when no secret is configured', () => {
    const { service } = buildService([]);

    expect(() => service.generate()).toThrow(BadRequestException);
  });

  it('mints keys that verify against the same secret', () => {
    const { service } = buildService([SECRET]);

    const keys = service.generate({ count: 3, expiresInDays: 7 });

    expect(keys).toHaveLength(3);
    expect(new Set(keys.map((item) => item.key)).size).toBe(3);
    for (const item of keys) {
      expect(item.key.startsWith('SDC-')).toBe(true);
      expect(service.verify(item.key)).toMatchObject({ valid: true });
      const days = (new Date(item.expiresAt).getTime() - Date.now()) / 86400000;
      expect(days).toBeGreaterThan(6.9);
      expect(days).toBeLessThan(7.1);
    }
  });

  it('clamps the requested count and lifetime', () => {
    const { service } = buildService([SECRET]);

    const keys = service.generate({
      count: 10_000,
      expiresInDays: 10_000,
    });

    expect(keys).toHaveLength(MAX_REGISTRATION_KEYS_PER_REQUEST);
    const days = (new Date(keys[0].expiresAt).getTime() - Date.now()) / 86400000;
    expect(days).toBeLessThanOrEqual(MAX_REGISTRATION_KEY_DAYS);
  });

  it('defaults to a single key', () => {
    const { service } = buildService([SECRET]);

    expect(service.generate()).toHaveLength(1);
  });

  it('writes an audit event without the key values', () => {
    const { service, auditService } = buildService([SECRET]);

    const keys = service.generate({ count: 2, expiresInDays: 30 });

    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'registration_key.created',
        metadata: { count: 2, expiresInDays: 30 },
      }),
    );
    expect(JSON.stringify(auditService.log.mock.calls)).not.toContain(
      keys[0].key,
    );
  });
});
