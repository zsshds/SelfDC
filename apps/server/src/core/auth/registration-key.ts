import { createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'crypto';

/**
 * Self-registration keys.
 *
 * A key is a short, typo-resistant, offline-verifiable token that gates public
 * self-registration. It is not a password: it only proves that whoever signs up
 * received a key that was minted by an operator holding the server secret.
 *
 * Layout of the 20 decoded bytes:
 *
 *   0        version (1 byte)
 *   1..5     expiry, unix seconds (5 bytes, big endian)
 *   6..9     random nonce (4 bytes)
 *   10..19   HMAC-SHA256(derivedKey, bytes 0..9) truncated to 10 bytes
 *
 * The token is printed as Crockford base32 (no I, L, O, U) in 4 character
 * groups, e.g. SDC-8HKQ-2M4T-... A 80 bit tag makes guessing infeasible and the
 * signature makes keys unforgeable without the server secret.
 */

const KEY_PREFIX = 'SDC';
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const VERSION = 1;
const PAYLOAD_BYTES = 10;
const SIGNATURE_BYTES = 10;
const KEY_BYTES = PAYLOAD_BYTES + SIGNATURE_BYTES;
const KEY_CHARS = (KEY_BYTES * 8) / 5; // 32
const GROUP_SIZE = 4;
const MAX_EXPIRY_SECONDS = 0xffffffffff; // 5 bytes
const DEFAULT_EXPIRY_DAYS = 7;
const MIN_SECRET_LENGTH = 32;

export interface GenerateRegistrationKeyOptions {
  /** Server secret (one of the values from SELF_REGISTRATION_KEY_SECRET). */
  secret: string;
  /** Days until the key stops working. Defaults to 7. */
  expiresInDays?: number;
  /** Fixed point in time, for tests. */
  now?: Date;
}

export interface RegistrationKeyVerification {
  valid: boolean;
  /** Set when valid. */
  expiresAt?: Date;
  /** Set when invalid. */
  reason?: RegistrationKeyVerificationFailure;
}

export type RegistrationKeyVerificationFailure = 'malformed' | 'invalid' | 'expired';

function deriveKey(secret: string): Buffer {
  return Buffer.from(
    hkdfSync(
      'sha256',
      Buffer.from(secret, 'utf8'),
      Buffer.from('selfdc/self-registration', 'utf8'),
      Buffer.from('registration-key-v1', 'utf8'),
      32,
    ),
  );
}

function hmac(payload: Buffer, secret: string): Buffer {
  return createHmac('sha256', deriveKey(secret)).update(payload).digest();
}

function base32Encode(bytes: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += ALPHABET[(value << (5 - bits)) & 31];
  }
  return out;
}

function base32Decode(input: string): Buffer | null {
  const out: number[] = [];
  let bits = 0;
  let value = 0;
  for (const char of input) {
    const index = ALPHABET.indexOf(char);
    if (index === -1) return null;
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** Uppercase, drop separators, fold the Crockford ambiguous characters. */
function normalizeKey(input: string): string {
  const cleaned = input
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/[IL]/g, '1')
    .replace(/O/g, '0');

  return cleaned.startsWith(KEY_PREFIX) &&
    cleaned.length === KEY_PREFIX.length + KEY_CHARS
    ? cleaned.slice(KEY_PREFIX.length)
    : cleaned;
}

function formatKey(encoded: string): string {
  const groups: string[] = [];
  for (let i = 0; i < encoded.length; i += GROUP_SIZE) {
    groups.push(encoded.slice(i, i + GROUP_SIZE));
  }
  return [KEY_PREFIX, ...groups].join('-');
}

export function isStrongRegistrationKeySecret(secret: string): boolean {
  return secret.trim().length >= MIN_SECRET_LENGTH;
}

export function getRegistrationKeySecretMinLength(): number {
  return MIN_SECRET_LENGTH;
}

/**
 * Mint a new registration key. Expiry is embedded in the key, so no storage is
 * needed and every instance can verify it on its own.
 */
export function generateRegistrationKey(
  options: GenerateRegistrationKeyOptions,
): string {
  const { secret, now = new Date() } = options;
  const expiresInDays = options.expiresInDays ?? DEFAULT_EXPIRY_DAYS;

  if (!secret) {
    throw new Error('A registration key secret is required');
  }
  if (!Number.isFinite(expiresInDays) || expiresInDays <= 0) {
    throw new Error('expiresInDays must be a positive number');
  }

  const expiresAt = Math.floor(now.getTime() / 1000) + Math.round(expiresInDays * 86400);
  if (expiresAt > MAX_EXPIRY_SECONDS) {
    throw new Error('expiresInDays is too far in the future');
  }

  const payload = Buffer.alloc(PAYLOAD_BYTES);
  payload[0] = VERSION;
  payload.writeUIntBE(expiresAt, 1, 5);
  randomBytes(4).copy(payload, 6);

  const tag = hmac(payload, secret).subarray(0, SIGNATURE_BYTES);
  return formatKey(base32Encode(Buffer.concat([payload, tag])));
}

/**
 * Verify a key against all configured secrets (the list allows rotation: add a
 * new secret first, re-issue keys, then drop the old one).
 */
export function verifyRegistrationKey(options: {
  key: string | null | undefined;
  secrets: string[];
  now?: Date;
}): RegistrationKeyVerification {
  const { key, secrets, now = new Date() } = options;

  if (!key || typeof key !== 'string') return { valid: false, reason: 'malformed' };

  const bytes = base32Decode(normalizeKey(key));
  if (!bytes || bytes.length !== KEY_BYTES) {
    return { valid: false, reason: 'malformed' };
  }
  if (bytes[0] !== VERSION) {
    return { valid: false, reason: 'invalid' };
  }

  const payload = bytes.subarray(0, PAYLOAD_BYTES);
  const tag = bytes.subarray(PAYLOAD_BYTES);

  let signatureValid = false;
  for (const secret of secrets) {
    const candidate = hmac(payload, secret).subarray(0, SIGNATURE_BYTES);
    // Compare against every secret so timing does not reveal which one matched.
    if (timingSafeEqual(candidate, tag)) signatureValid = true;
  }
  if (!signatureValid) return { valid: false, reason: 'invalid' };

  const expiresAt = new Date(payload.readUIntBE(1, 5) * 1000);
  if (expiresAt.getTime() <= now.getTime()) {
    return { valid: false, reason: 'expired' };
  }

  return { valid: true, expiresAt };
}
