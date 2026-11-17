// Encryption keys (foundation). Read from environment variables, never from
// code or the database:
//
//   ENCRYPTION_MASTER_KEY           32 random bytes, base64. Encrypts each
//                                   student's own data key (see index.ts).
//   ENCRYPTION_MASTER_KEY_PREVIOUS  Optional, comma-separated. Older master
//                                   keys, still accepted for reading while
//                                   `npm run db:migrate` re-encrypts data keys
//                                   under the current one (key rotation).
//   EMAIL_INDEX_KEY                 32 random bytes, base64. HMAC key for the
//                                   email lookup hash.
//
// Each Vercel environment (production, preview) has its own keys, generated
// with `npm run keys:generate`. Local development and tests fall back to
// fixed, public dev keys, so they need no setup; those are refused on Vercel
// and with NODE_ENV=production, so real data is never encrypted with them.

import crypto from 'node:crypto';

export type MasterKey = { id: string; key: Buffer };
export type Keys = { master: MasterKey; previous: MasterKey[]; emailIndex: Buffer; dev: boolean };

export class KeyConfigError extends Error {}

const KEY_BYTES = 32;

/** Short, non-secret id of a master key, stored next to everything it encrypts. */
export const keyId = (key: Buffer) => crypto.createHash('sha256').update(key).digest('hex').slice(0, 8);

// Public on purpose: these protect nothing but made-up dev and test data.
const devKey = (label: string) => crypto.createHash('sha256').update(`gsb-os dev only, not secret: ${label}`).digest();

let cached: { sig: string; keys: Keys } | undefined;

/** The keys for this process, from `env` (process.env by default). */
export function getKeys(env: NodeJS.ProcessEnv = process.env): Keys {
  const sig = [env.ENCRYPTION_MASTER_KEY, env.ENCRYPTION_MASTER_KEY_PREVIOUS, env.EMAIL_INDEX_KEY, env.VERCEL, env.NODE_ENV].join('|');
  if (cached?.sig !== sig) cached = { sig, keys: loadKeys(env) };
  return cached.keys;
}

function loadKeys(env: NodeJS.ProcessEnv): Keys {
  const master = env.ENCRYPTION_MASTER_KEY;
  const emailIndex = env.EMAIL_INDEX_KEY;
  if (!master && !emailIndex) {
    if (env.VERCEL || env.NODE_ENV === 'production') {
      throw new KeyConfigError(
        'ENCRYPTION_MASTER_KEY and EMAIL_INDEX_KEY are not set. Generate them with `npm run keys:generate` ' +
          "and add them to this Vercel environment's variables.",
      );
    }
    const key = devKey('master');
    return { master: { id: keyId(key), key }, previous: [], emailIndex: devKey('email index'), dev: true };
  }
  if (!master || !emailIndex) {
    throw new KeyConfigError('Set both ENCRYPTION_MASTER_KEY and EMAIL_INDEX_KEY, or neither (local development only).');
  }
  const key = parseKey('ENCRYPTION_MASTER_KEY', master);
  const previous = (env.ENCRYPTION_MASTER_KEY_PREVIOUS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => parseKey('ENCRYPTION_MASTER_KEY_PREVIOUS', s))
    .map((k) => ({ id: keyId(k), key: k }));
  return { master: { id: keyId(key), key }, previous, emailIndex: parseKey('EMAIL_INDEX_KEY', emailIndex), dev: false };
}

function parseKey(name: string, value: string): Buffer {
  const key = Buffer.from(value.trim(), 'base64');
  if (key.length !== KEY_BYTES) {
    throw new KeyConfigError(`${name} must be ${KEY_BYTES} random bytes in base64. Generate one with \`npm run keys:generate\`.`);
  }
  return key;
}

/** A new random key, base64, for `npm run keys:generate`. */
export const generateKey = () => crypto.randomBytes(KEY_BYTES).toString('base64');
