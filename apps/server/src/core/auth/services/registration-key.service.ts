import { Injectable, Logger } from '@nestjs/common';
import { EnvironmentService } from '../../../integrations/environment/environment.service';
import {
  getRegistrationKeySecretMinLength,
  isStrongRegistrationKeySecret,
  RegistrationKeyVerification,
  verifyRegistrationKey,
} from '../registration-key';

/**
 * Gates public self-registration behind a signed, expiring key.
 *
 * The gate is active as soon as SELF_REGISTRATION_KEY_SECRET is configured, so
 * an instance that never sets it keeps today's behaviour (open signup when the
 * workspace enables self-registration).
 */
@Injectable()
export class RegistrationKeyService {
  private readonly logger = new Logger(RegistrationKeyService.name);

  constructor(private readonly environmentService: EnvironmentService) {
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
}
