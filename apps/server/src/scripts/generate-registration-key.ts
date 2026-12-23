/**
 * Mint self-registration keys.
 *
 *   pnpm --filter ./apps/server run registration-key:generate
 *   pnpm --filter ./apps/server run registration-key:generate -- --days 3 --count 5
 *
 * The server must have the same SELF_REGISTRATION_KEY_SECRET (from .env) that
 * this script reads, otherwise the keys it prints are rejected.
 *
 * To create a secret:
 *   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
 */
import * as dotenv from 'dotenv';
import { envPath } from '../common/helpers';
import { generateRegistrationKey, isStrongRegistrationKeySecret } from '../core/auth/registration-key';

dotenv.config({ path: envPath });

function readFlag(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  if (index !== -1 && process.argv[index + 1]) return process.argv[index + 1];

  const inline = process.argv.find((arg) => arg.startsWith(`--${name}=`));
  return inline ? inline.slice(name.length + 3) : undefined;
}

function positiveNumber(value: string | undefined, fallback: number, flag: string): number {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    console.error(`--${flag} must be a positive number`);
    process.exit(1);
  }
  return parsed;
}

const secrets = (process.env.SELF_REGISTRATION_KEY_SECRET ?? '')
  .split(',')
  .map((secret) => secret.trim())
  .filter(Boolean);

if (!secrets.length) {
  console.error(
    'SELF_REGISTRATION_KEY_SECRET is not set.\n' +
      'Generate a secret, put it in .env, restart the server, then run this again:\n' +
      '  node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'base64url\'))"',
  );
  process.exit(1);
}

const days = positiveNumber(readFlag('days'), 7, 'days');
const count = Math.floor(positiveNumber(readFlag('count'), 1, 'count'));
const appUrl = process.env.APP_URL?.replace(/\/+$/, '');

const weak = secrets.filter((secret) => !isStrongRegistrationKeySecret(secret));
if (weak.length) {
  console.warn(
    `warning: ${weak.length} secret(s) are shorter than 32 characters; generate one with:\n` +
      '  node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'base64url\'))"',
  );
}

console.log(
  `Signing with the first of ${secrets.length} configured secret(s); keys expire in ${days} day(s).`,
);
for (let i = 0; i < count; i++) {
  const key = generateRegistrationKey({ secret: secrets[0], expiresInDays: days });
  console.log('  ' + key + (appUrl ? `   ${appUrl}/register` : ''));
}
