import { createHash, randomBytes } from 'node:crypto';
import { Secret, TOTP, URI } from 'otpauth';

export const MFA_ISSUER = 'SelfDC';
const BACKUP_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const BACKUP_CODE_LENGTH = 8;
const BACKUP_CODE_COUNT = 8;

export function createTotpSecret(): Secret {
  return new Secret({ size: 20 });
}

export function createTotp(label: string, secret: Secret): TOTP {
  return new TOTP({
    issuer: MFA_ISSUER,
    label,
    secret,
    digits: 6,
    period: 30,
    algorithm: 'SHA1',
  });
}

export function createOtpAuthUri(label: string, secret: Secret): string {
  return URI.stringify(createTotp(label, secret));
}

export function verifyTotpCode(
  label: string,
  base32Secret: string,
  code: string,
): boolean {
  if (!base32Secret || !/^\d{6}$/.test(code)) {
    return false;
  }

  const totp = createTotp(label, Secret.fromBase32(base32Secret));
  return totp.validate({ token: code, window: 1 }) !== null;
}

export function generateBackupCodes(): {
  plainCodes: string[];
  hashedCodes: string[];
} {
  const plainCodes: string[] = [];
  const bytes = randomBytes(BACKUP_CODE_COUNT * BACKUP_CODE_LENGTH);
  for (let index = 0; index < BACKUP_CODE_COUNT; index += 1) {
    let code = '';
    for (let offset = 0; offset < BACKUP_CODE_LENGTH; offset += 1) {
      const byte = bytes[index * BACKUP_CODE_LENGTH + offset];
      code += BACKUP_CODE_ALPHABET[byte % BACKUP_CODE_ALPHABET.length];
    }
    plainCodes.push(code);
  }

  return {
    plainCodes,
    hashedCodes: plainCodes.map(hashBackupCode),
  };
}

export function hashBackupCode(code: string): string {
  return createHash('sha256')
    .update(code.trim().toUpperCase())
    .digest('hex');
}

export function findBackupCodeIndex(
  hashedCodes: string[] | null | undefined,
  code: string,
): number {
  if (!hashedCodes?.length) return -1;
  const hash = hashBackupCode(code);
  return hashedCodes.findIndex((stored) => stored === hash);
}
