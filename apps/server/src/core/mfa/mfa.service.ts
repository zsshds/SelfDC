import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { FastifyReply, FastifyRequest } from 'fastify';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { UserRepo } from '@docmost/db/repos/user/user.repo';
import { WorkspaceRepo } from '@docmost/db/repos/workspace/workspace.repo';
import { User, Workspace } from '@docmost/db/types/entity.types';
import { SessionService } from '../session/session.service';
import { TokenService } from '../auth/services/token.service';
import { EnvironmentService } from '../../integrations/environment/environment.service';
import { LoginDto } from '../auth/dto/login.dto';
import { JwtMfaTokenPayload, JwtType } from '../auth/dto/jwt-payload';
import { comparePasswordHash, isUserDisabled } from '../../common/helpers';
import {
  AUDIT_SERVICE,
  IAuditService,
} from '../../integrations/audit/audit.service';
import {
  AuditEvent,
  AuditResource,
} from '../../common/events/audit-events';
import {
  createOtpAuthUri,
  createTotpSecret,
  findBackupCodeIndex,
  generateBackupCodes,
  verifyTotpCode,
} from './totp.util';

export const MFA_COOKIE_NAME = 'mfaToken';
const MFA_COOKIE_TTL_MS = 5 * 60 * 1000;

@Injectable()
export class MfaService {
  private readonly logger = new Logger(MfaService.name);

  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly userRepo: UserRepo,
    private readonly workspaceRepo: WorkspaceRepo,
    private readonly sessionService: SessionService,
    private readonly tokenService: TokenService,
    private readonly environmentService: EnvironmentService,
    @Inject(AUDIT_SERVICE) private readonly auditService: IAuditService,
  ) {}

  /**
   * Called from the login controller before the regular password login. When
   * MFA is required for this login, a short-lived transfer cookie is issued and
   * the caller must complete /mfa/verify. Otherwise null is returned and the
   * regular login flow continues.
   */
  async checkMfaRequirements(
    loginInput: LoginDto,
    workspace: Workspace,
    res: FastifyReply,
  ): Promise<{
    userHasMfa: boolean;
    requiresMfaSetup: boolean;
    isMfaEnforced: boolean;
  } | null> {
    const user = await this.userRepo.findByEmail(loginInput.email, workspace.id, {
      includePassword: true,
    });

    if (!user || isUserDisabled(user)) {
      return null;
    }

    const mfa = await this.getMfaRow(user.id, workspace.id);
    const userHasMfa = mfa?.isEnabled === true;
    const isMfaEnforced = workspace.enforceMfa === true;

    if (!userHasMfa && !isMfaEnforced) {
      return null;
    }

    const passwordMatches = await comparePasswordHash(
      loginInput.password,
      user.password,
    );
    if (!passwordMatches) {
      // Let the regular login flow produce the standard error.
      return null;
    }

    const transferToken = await this.tokenService.generateMfaToken(
      user,
      workspace.id,
    );
    this.setMfaCookie(res, transferToken);

    return {
      userHasMfa,
      requiresMfaSetup: !userHasMfa && isMfaEnforced,
      isMfaEnforced,
    };
  }

  async getStatus(user: User, workspace: Workspace) {
    const mfa = await this.getMfaRow(user.id, workspace.id);

    return {
      isEnabled: mfa?.isEnabled === true,
      method: mfa?.isEnabled ? mfa.method : null,
      backupCodesCount: mfa?.backupCodes?.length ?? 0,
    };
  }

  async setup(user: User, workspace: Workspace) {
    const existing = await this.getMfaRow(user.id, workspace.id);
    if (existing?.isEnabled) {
      throw new BadRequestException('Two-factor authentication is already enabled');
    }

    const secret = createTotpSecret();
    const otpauthUri = createOtpAuthUri(user.email, secret);
    const qrCode = await this.renderQrCode(otpauthUri);

    await this.db
      .insertInto('userMfa')
      .values({
        userId: user.id,
        workspaceId: workspace.id,
        method: 'totp',
        secret: secret.base32,
        isEnabled: false,
      })
      .onConflict((oc) =>
        oc.column('userId').doUpdateSet({
          secret: secret.base32,
          method: 'totp',
          isEnabled: false,
          backupCodes: null,
          updatedAt: new Date(),
        }),
      )
      .execute();

    return {
      method: 'totp',
      qrCode,
      manualKey: secret.base32,
    };
  }

  async enable(user: User, workspace: Workspace, verificationCode: string) {
    const mfa = await this.getMfaRow(user.id, workspace.id);
    if (!mfa?.secret) {
      throw new BadRequestException('Start MFA setup before verifying');
    }

    if (!verifyTotpCode(user.email, mfa.secret, verificationCode)) {
      throw new BadRequestException('Invalid verification code');
    }

    const { plainCodes, hashedCodes } = generateBackupCodes();

    await this.db
      .updateTable('userMfa')
      .set({
        isEnabled: true,
        backupCodes: hashedCodes,
        updatedAt: new Date(),
      })
      .where('userId', '=', user.id)
      .execute();

    this.auditService.log({
      event: AuditEvent.USER_MFA_ENABLED,
      resourceType: AuditResource.USER,
      resourceId: user.id,
    });

    return { success: true, backupCodes: plainCodes };
  }

  async disable(
    user: User,
    workspace: Workspace,
    confirmPassword?: string,
  ): Promise<{ success: boolean }> {
    await this.assertPassword(user, workspace, confirmPassword);

    await this.db
      .deleteFrom('userMfa')
      .where('userId', '=', user.id)
      .execute();

    this.auditService.log({
      event: AuditEvent.USER_MFA_DISABLED,
      resourceType: AuditResource.USER,
      resourceId: user.id,
    });

    return { success: true };
  }

  async generateBackupCodes(
    user: User,
    workspace: Workspace,
    confirmPassword?: string,
  ) {
    await this.assertPassword(user, workspace, confirmPassword);

    const mfa = await this.getMfaRow(user.id, workspace.id);
    if (!mfa?.isEnabled) {
      throw new BadRequestException('Two-factor authentication is not enabled');
    }

    const { plainCodes, hashedCodes } = generateBackupCodes();
    await this.db
      .updateTable('userMfa')
      .set({ backupCodes: hashedCodes, updatedAt: new Date() })
      .where('userId', '=', user.id)
      .execute();

    this.auditService.log({
      event: AuditEvent.USER_MFA_BACKUP_CODE_GENERATED,
      resourceType: AuditResource.USER,
      resourceId: user.id,
    });

    return { backupCodes: plainCodes };
  }

  async verify(
    code: string,
    req: FastifyRequest,
    res: FastifyReply,
  ): Promise<void> {
    const payload = await this.readTransferToken(req);
    const user = await this.userRepo.findById(payload.sub, payload.workspaceId);
    if (!user || isUserDisabled(user)) {
      throw new UnauthorizedException();
    }

    const mfa = await this.getMfaRow(user.id, payload.workspaceId);
    if (!mfa?.isEnabled || !mfa.secret) {
      throw new UnauthorizedException('Two-factor authentication is not enabled');
    }

    const validTotp = verifyTotpCode(user.email, mfa.secret, code);
    let usedBackupCodes: string[] | null = null;

    if (!validTotp) {
      const index = findBackupCodeIndex(mfa.backupCodes, code);
      if (index === -1) {
        throw new UnauthorizedException('Invalid verification code');
      }
      usedBackupCodes = [...mfa.backupCodes];
      usedBackupCodes.splice(index, 1);
    }

    if (usedBackupCodes) {
      await this.db
        .updateTable('userMfa')
        .set({ backupCodes: usedBackupCodes, updatedAt: new Date() })
        .where('userId', '=', user.id)
        .execute();
    }

    const authToken = await this.sessionService.createSessionAndToken(user);
    this.setAuthCookie(res, authToken);
    this.clearMfaCookie(res);

    this.auditService.setActorId(user.id);
    this.auditService.log({
      event: AuditEvent.USER_LOGIN,
      resourceType: AuditResource.USER,
      resourceId: user.id,
      metadata: { source: 'mfa' },
    });
  }

  async validateAccess(req: FastifyRequest) {
    try {
      const payload = await this.readTransferToken(req);
      const user = await this.userRepo.findById(payload.sub, payload.workspaceId);
      if (!user || isUserDisabled(user)) {
        return { valid: false };
      }

      const workspace = await this.workspaceRepo.findById(payload.workspaceId);
      if (!workspace) {
        return { valid: false };
      }

      const mfa = await this.getMfaRow(user.id, payload.workspaceId);
      const userHasMfa = mfa?.isEnabled === true;
      const isMfaEnforced = workspace.enforceMfa === true;

      return {
        valid: true,
        isTransferToken: true,
        requiresMfaSetup: !userHasMfa && isMfaEnforced,
        userHasMfa,
        isMfaEnforced,
      };
    } catch {
      return { valid: false };
    }
  }

  /**
   * Resolves the user behind a pending MFA login. Used by the setup/enable
   * endpoints so users forced to enroll by workspace policy can finish setup
   * before they have a real session.
   */
  async resolveTransferUser(req: FastifyRequest): Promise<User | null> {
    try {
      const payload = await this.readTransferToken(req);
      const user = await this.userRepo.findById(payload.sub, payload.workspaceId);
      if (!user || isUserDisabled(user)) return null;
      return user;
    } catch {
      return null;
    }
  }

  private async readTransferToken(
    req: FastifyRequest,
  ): Promise<JwtMfaTokenPayload> {
    const token = (req as any).cookies?.[MFA_COOKIE_NAME];
    if (!token) {
      throw new UnauthorizedException('Missing MFA transfer token');
    }

    return (await this.tokenService.verifyJwt(
      token,
      JwtType.MFA_TOKEN,
    )) as JwtMfaTokenPayload;
  }

  private async assertPassword(
    user: User,
    workspace: Workspace,
    confirmPassword?: string,
  ): Promise<void> {
    const fullUser = await this.userRepo.findById(user.id, workspace.id, {
      includePassword: true,
    });

    if (!fullUser) {
      throw new UnauthorizedException();
    }

    if (fullUser.hasGeneratedPassword) {
      return;
    }

    if (!confirmPassword) {
      throw new BadRequestException('Password confirmation is required');
    }

    const matches = await comparePasswordHash(
      confirmPassword,
      fullUser.password,
    );
    if (!matches) {
      throw new ForbiddenException('Incorrect password');
    }
  }

  private async getMfaRow(userId: string, workspaceId: string) {
    return this.db
      .selectFrom('userMfa')
      .selectAll()
      .where('userId', '=', userId)
      .where('workspaceId', '=', workspaceId)
      .executeTakeFirst();
  }

  private async renderQrCode(otpauthUri: string): Promise<string> {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const QRCode = require('qrcode');
      return await QRCode.toDataURL(otpauthUri, {
        margin: 1,
        width: 240,
      });
    } catch (error) {
      this.logger.error(`Failed to render MFA QR code: ${error}`);
      return otpauthUri;
    }
  }

  private setMfaCookie(res: FastifyReply, token: string): void {
    res.setCookie(MFA_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      expires: new Date(Date.now() + MFA_COOKIE_TTL_MS),
      secure: this.environmentService.isHttps(),
    });
  }

  private clearMfaCookie(res: FastifyReply): void {
    res.clearCookie(MFA_COOKIE_NAME, { path: '/' });
  }

  private setAuthCookie(res: FastifyReply, token: string): void {
    res.setCookie('authToken', token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      expires: this.environmentService.getCookieExpiresIn(),
      secure: this.environmentService.isHttps(),
    });
  }
}
