// Password hashing: argon2id with OWASP's recommended parameters, stored as a
// PHC-style string. Ported from A10. Needs Node 24.7+ (crypto.argon2).
//
// Uses the callback form of crypto.argon2, which runs on libuv's thread pool,
// so a burst of sign-ins doesn't block every other request on the instance
// the way argon2Sync did. The stored format is unchanged, so hashes made by
// the old sync code still verify.

import crypto from 'node:crypto';

const A2 = { memory: 19456, passes: 2, parallelism: 1, tagLength: 32 };
const PHC_RE = /^\$argon2id\$m=(\d+),t=(\d+),p=(\d+)\$([^$]+)\$([^$]+)$/;

function argon2id(params: crypto.Argon2Parameters): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.argon2('argon2id', params, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const tag = await argon2id({ message: password, nonce: salt, ...A2 });
  return `$argon2id$m=${A2.memory},t=${A2.passes},p=${A2.parallelism}$${salt.toString('base64')}$${tag.toString('base64')}`;
}

/** False for a wrong password or a malformed (or missing) stored hash. */
export async function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  const m = stored ? PHC_RE.exec(stored) : null;
  if (!m) return false;
  const expected = Buffer.from(m[5], 'base64');
  const tag = await argon2id({
    message: password,
    nonce: Buffer.from(m[4], 'base64'),
    memory: +m[1],
    passes: +m[2],
    parallelism: +m[3],
    tagLength: expected.length,
  });
  return crypto.timingSafeEqual(tag, expected);
}

let dummy: Promise<string> | undefined;
/**
 * A real hash of a throwaway password. Sign-in verifies against it when the
 * email has no account (or no password), so that takes as long as a wrong
 * password and the timing doesn't reveal which emails have accounts.
 */
export function dummyHash(): Promise<string> {
  dummy ??= hashPassword(crypto.randomBytes(16).toString('base64')).catch((e) => {
    dummy = undefined;
    throw e;
  });
  return dummy;
}
