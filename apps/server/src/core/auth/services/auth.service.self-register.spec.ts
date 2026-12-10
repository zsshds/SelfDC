import { ForbiddenException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { UserRole } from '../../../common/helpers/types/permission';

const WORKSPACE = {
  id: 'ws-1',
  enforceSso: false,
  settings: { selfRegistrationEnabled: true },
  emailDomains: [],
} as any;

const INPUT = {
  name: 'Ada',
  email: 'ada@example.com',
  password: 'sup3r-secret-pw',
  registrationKey: 'SDC-0000-0000-0000-0000-0000-0000-0000-0000',
};

function buildService(keyResult: { valid: boolean; reason?: string }) {
  const signupService = { signup: jest.fn().mockResolvedValue({ id: 'u-1' }) };
  const registrationKeyService = {
    isRequired: jest.fn().mockReturnValue(true),
    verify: jest.fn().mockReturnValue(keyResult),
  };
  const environmentService = {
    isSelfHosted: jest.fn().mockReturnValue(true),
    isCloud: jest.fn().mockReturnValue(false),
  };
  const db = {
    selectFrom: () => {
      const builder: any = {
        select: () => builder,
        where: () => builder,
        executeTakeFirst: async () => undefined,
      };
      return builder;
    },
  };

  const service = new AuthService(
    signupService as any,
    registrationKeyService as any,
    {} as any, // tokenService
    {} as any, // sessionService
    {} as any, // userSessionRepo
    {} as any, // userRepo
    {} as any, // userTokenRepo
    {} as any, // mailService
    {} as any, // domainService
    environmentService as any,
    {} as any, // eventEmitter
    db as any,
    {} as any, // auditService
    {} as any, // wsService
  );

  return { service, signupService, registrationKeyService };
}

describe('AuthService.selfRegister registration key', () => {
  it('creates a member when the key is valid', async () => {
    const { service, signupService } = buildService({ valid: true });

    await service.selfRegister(INPUT, WORKSPACE);

    expect(signupService.signup).toHaveBeenCalledWith(
      { name: 'Ada', email: 'ada@example.com', password: 'sup3r-secret-pw', role: UserRole.MEMBER },
      'ws-1',
    );
  });

  it('rejects a missing or forged key before touching the database', async () => {
    const { service, signupService } = buildService({ valid: false, reason: 'invalid' });

    await expect(service.selfRegister({ ...INPUT, registrationKey: undefined }, WORKSPACE)).rejects.toThrow(
      ForbiddenException,
    );
    expect(signupService.signup).not.toHaveBeenCalled();
  });

  it('tells the user when the key expired', async () => {
    const { service } = buildService({ valid: false, reason: 'expired' });

    await expect(service.selfRegister(INPUT, WORKSPACE)).rejects.toThrow('expired');
  });

  it('stays open when no secret is configured', async () => {
    const { service, signupService, registrationKeyService } = buildService({ valid: false });
    registrationKeyService.isRequired.mockReturnValue(false);

    await service.selfRegister({ ...INPUT, registrationKey: undefined }, WORKSPACE);

    expect(registrationKeyService.verify).not.toHaveBeenCalled();
    expect(signupService.signup).toHaveBeenCalled();
  });

  it('refuses when the workspace has self-registration turned off', async () => {
    const { service, signupService } = buildService({ valid: true });

    await expect(
      service.selfRegister(INPUT, { ...WORKSPACE, settings: { selfRegistrationEnabled: false } }),
    ).rejects.toThrow(ForbiddenException);
    expect(signupService.signup).not.toHaveBeenCalled();
  });
});
