// Password hashing: argon2id with OWASP's recommended parameters, stored as a
// PHC-style string. Ported from A10. Needs Node 24.7+ (crypto.argon2Sync).

import crypto from 'node:crypto';

const A2 = { memory: 19456, passes: 2, parallelism: 1, tagLength: 32 };
const PHC_RE = /^\$argon2id\$m=(\d+),t=(\d+),p=(\d+)\$([^$]+)\$([^$]+)$/;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const tag = crypto.argon2Sync('argon2id', { message: password, nonce: salt, ...A2 });
  return `$argon2id$m=${A2.memory},t=${A2.passes},p=${A2.parallelism}$${salt.toString('base64')}$${tag.toString('base64')}`;
}

/** False for a wrong password or a malformed (or missing) stored hash. */
export function verifyPassword(password: string, stored: string | null | undefined): boolean {
  const m = stored ? PHC_RE.exec(stored) : null;
  if (!m) return false;
  const expected = Buffer.from(m[5], 'base64');
  const tag = crypto.argon2Sync('argon2id', {
    message: password,
    nonce: Buffer.from(m[4], 'base64'),
    memory: +m[1],
    passes: +m[2],
    parallelism: +m[3],
    tagLength: expected.length,
  });
  return crypto.timingSafeEqual(tag, expected);
}

let dummy: string | undefined;
/**
 * A real hash of a throwaway password. Sign-in verifies against it when the
 * email has no account (or no password), so that takes as long as a wrong
 * password and the timing doesn't reveal which emails have accounts.
 */
export function dummyHash(): string {
  return (dummy ??= hashPassword(crypto.randomBytes(16).toString('base64')));
}
