import { Secret, TOTP } from 'otpauth';
import {
  createOtpAuthUri,
  createTotpSecret,
  findBackupCodeIndex,
  generateBackupCodes,
  hashBackupCode,
  verifyTotpCode,
} from './totp.util';

function currentCode(base32Secret: string, label = 'user@example.com') {
  return new TOTP({
    issuer: 'SelfDC',
    label,
    secret: Secret.fromBase32(base32Secret),
  }).generate();
}

describe('totp utilities', () => {
  it('accepts a current code and rejects a wrong one', () => {
    const secret = createTotpSecret();
    const code = currentCode(secret.base32);
    expect(verifyTotpCode('user@example.com', secret.base32, code)).toBe(true);
    expect(verifyTotpCode('user@example.com', secret.base32, '000000')).toBe(false);
  });

  it('rejects malformed codes without throwing', () => {
    const secret = createTotpSecret();
    expect(verifyTotpCode('user@example.com', secret.base32, 'abc')).toBe(false);
    expect(verifyTotpCode('user@example.com', '', '123456')).toBe(false);
  });

  it('builds an otpauth URI with the issuer and label', () => {
    const secret = createTotpSecret();
    const uri = createOtpAuthUri('user@example.com', secret);
    expect(uri.startsWith('otpauth://totp/')).toBe(true);
    expect(uri).toContain('issuer=SelfDC');
    expect(uri).toContain(secret.base32);
  });

  it('generates unique 8-character backup codes stored as hashes', () => {
    const { plainCodes, hashedCodes } = generateBackupCodes();
    expect(plainCodes).toHaveLength(8);
    expect(new Set(plainCodes).size).toBe(8);
    for (const code of plainCodes) {
      expect(code).toMatch(/^[A-Z2-9]{8}$/);
      expect(code).not.toBe(hashBackupCode(code));
    }
    expect(hashedCodes).toEqual(plainCodes.map(hashBackupCode));
  });

  it('finds a backup code case-insensitively and returns -1 when missing', () => {
    const { plainCodes, hashedCodes } = generateBackupCodes();
    expect(findBackupCodeIndex(hashedCodes, plainCodes[3].toLowerCase())).toBe(3);
    expect(findBackupCodeIndex(hashedCodes, 'ZZZZZZZZ')).toBe(-1);
    expect(findBackupCodeIndex(null, plainCodes[0])).toBe(-1);
  });
});
