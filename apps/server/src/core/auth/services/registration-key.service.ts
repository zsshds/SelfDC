import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import { EnvironmentService } from '../../../integrations/environment/environment.service';
import {
  AUDIT_SERVICE,
  IAuditService,
} from '../../../integrations/audit/audit.service';
import { AuditEvent, AuditResource } from '../../../common/events/audit-events';
import {
  generateRegistrationKey,
  getRegistrationKeySecretMinLength,
  isStrongRegistrationKeySecret,
  RegistrationKeyVerification,
  verifyRegistrationKey,
} from '../registration-key';

export const MIN_REGISTRATION_KEYS_PER_REQUEST = 1;
export const MAX_REGISTRATION_KEYS_PER_REQUEST = 50;
export const DEFAULT_REGISTRATION_KEY_DAYS = 7;
export const MAX_REGISTRATION_KEY_DAYS = 365;

export interface GeneratedRegistrationKey {
  key: string;
  /** ISO timestamp the key stops working at. */
  expiresAt: string;
}

export interface GenerateRegistrationKeysOptions {
  count?: number;
  expiresInDays?: number;
}

/**
 * Gates public self-registration behind a signed, expiring key.
 *
 * The gate is active as soon as SELF_REGISTRATION_KEY_SECRET is configured, so
 * an instance that never sets it keeps today's behaviour (open signup when the
 * workspace enables self-registration).
 *
 * Keys are signed offline with that secret, so minting one never touches the
 * database: the admin endpoint and the CLI script share this code path.
 */
@Injectable()
export class RegistrationKeyService {
  private readonly logger = new Logger(RegistrationKeyService.name);

  constructor(
    private readonly environmentService: EnvironmentService,
    @Inject(AUDIT_SERVICE) private readonly auditService: IAuditService,
  ) {
    const secrets = this.environmentService.getSelfRegistrationKeySecrets();
    if (!secrets.length) return;

    const weak = secrets.filter((secret) => !isStrongRegistrationKeySecret(secret));
    if (weak.length) {
      this.logger.warn(
        `SELF_REGISTRATION_KEY_SECRET: ${weak.length} secret(s) are shorter than ` +
          `${getRegistrationKeySecretMinLength()} characters. Use at least 32 random characters.`,
      );
    }
  }

  isRequired(): boolean {
    return this.environmentService.getSelfRegistrationKeySecrets().length > 0;
  }

  verify(key: string | null | undefined): RegistrationKeyVerification {
    return verifyRegistrationKey({
      key,
      secrets: this.environmentService.getSelfRegistrationKeySecrets(),
    });
  }

  /**
   * Mint keys for admins to hand out. Anyone holding a key can create an
   * account, so this must stay behind an admin-only guard.
   */
  generate(
    options: GenerateRegistrationKeysOptions = {},
  ): GeneratedRegistrationKey[] {
    const secrets = this.environmentService.getSelfRegistrationKeySecrets();
    if (!secrets.length) {
      throw new BadRequestException(
        'SELF_REGISTRATION_KEY_SECRET is not configured on this instance, so registration keys cannot be issued.',
      );
    }

    const count = clamp(
      Math.floor(options.count ?? 1),
      MIN_REGISTRATION_KEYS_PER_REQUEST,
      MAX_REGISTRATION_KEYS_PER_REQUEST,
    );
    const expiresInDays = clamp(
      Math.floor(options.expiresInDays ?? DEFAULT_REGISTRATION_KEY_DAYS),
      1,
      MAX_REGISTRATION_KEY_DAYS,
    );

    const keys = Array.from({ length: count }, () => {
      const key = generateRegistrationKey({
        secret: secrets[0],
        expiresInDays,
      });
      const { expiresAt } = this.verify(key);
      return {
        key,
        expiresAt: (expiresAt ?? new Date()).toISOString(),
      };
    });

    void this.auditService.log({
      event: AuditEvent.REGISTRATION_KEY_CREATED,
      resourceType: AuditResource.REGISTRATION_KEY,
      metadata: { count, expiresInDays },
    });

    return keys;
  }
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}
