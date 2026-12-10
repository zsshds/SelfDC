import {
  generateRegistrationKey,
  verifyRegistrationKey,
} from './registration-key';

const SECRET = 'a'.repeat(43) + 'test-secret';
const NOW = new Date('2026-01-01T00:00:00.000Z');

function verify(key: string, secrets: string[] = [SECRET], now = NOW) {
  return verifyRegistrationKey({ key, secrets, now });
}

describe('registration keys', () => {
  it('mints keys that verify with the same secret', () => {
    const key = generateRegistrationKey({ secret: SECRET, expiresInDays: 7, now: NOW });

    expect(key).toMatch(/^SDC(-[0-9A-HJKMNP-TV-Z]{4}){8}$/);

    const result = verify(key);
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.expiresAt.toISOString()).toBe('2026-01-08T00:00:00.000Z');
    }
  });

  it('mints a different key every time', () => {
    const a = generateRegistrationKey({ secret: SECRET, now: NOW });
    const b = generateRegistrationKey({ secret: SECRET, now: NOW });
    expect(a).not.toBe(b);
  });

  it('accepts lowercase, spacing and ambiguous characters typed by hand', () => {
    const key = generateRegistrationKey({ secret: SECRET, now: NOW });
    const handTyped = key.toLowerCase().replace(/-/g, ' ');

    expect(verify(handTyped).valid).toBe(true);
    expect(verify(key.replace(/^SDC-/, '')).valid).toBe(true);
  });

  it('rejects keys signed with another secret', () => {
    const key = generateRegistrationKey({ secret: SECRET, now: NOW });
    expect(verify(key, ['b'.repeat(64)])).toEqual({ valid: false, reason: 'invalid' });
  });

  it('rejects tampered keys', () => {
    const key = generateRegistrationKey({ secret: SECRET, now: NOW });
    const tampered = key.slice(0, -1) + (key.endsWith('0') ? '1' : '0');
    expect(verify(tampered)).toEqual({ valid: false, reason: 'invalid' });
  });

  it('rejects expired keys', () => {
    const key = generateRegistrationKey({ secret: SECRET, expiresInDays: 1, now: NOW });
    const later = new Date(NOW.getTime() + 2 * 86400 * 1000);
    expect(verify(key, [SECRET], later)).toEqual({ valid: false, reason: 'expired' });
  });

  it('rejects missing and malformed input', () => {
    expect(verify(undefined as unknown as string)).toEqual({ valid: false, reason: 'malformed' });
    expect(verify('')).toEqual({ valid: false, reason: 'malformed' });
    expect(verify('not-a-key')).toEqual({ valid: false, reason: 'malformed' });
    expect(verify('SDC-1111-1111-1111-1111-1111-1111-1111-1111')).toEqual({
      valid: false,
      reason: 'invalid',
    });
  });

  it('accepts a key after rotating the secret when the old one is still configured', () => {
    const oldSecret = 'c'.repeat(64);
    const key = generateRegistrationKey({ secret: oldSecret, now: NOW });

    expect(verify(key, [SECRET]).valid).toBe(false);
    expect(verify(key, [SECRET, oldSecret]).valid).toBe(true);
  });

  it('refuses to mint without a secret', () => {
    expect(() => generateRegistrationKey({ secret: '', now: NOW })).toThrow();
  });
});
