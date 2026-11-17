// AES-256-GCM, the one cipher the app uses. A sealed value is text:
//
//   v1.<iv>.<ciphertext + auth tag>        (base64url parts)
//
// The "additional data" (aad) isn't stored; the reader must pass the same
// string. We use it to tie a value to its owner and field, so a value copied
// onto another student or another column fails to decrypt instead of being
// read in the wrong place.

import crypto from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const VERSION = 'v1';
const IV_BYTES = 12;
const TAG_BYTES = 16;

export class DecryptError extends Error {
  constructor() {
    super("Couldn't decrypt a stored value: wrong key, wrong owner or field, or the value was changed.");
  }
}

export function seal(key: Buffer, plaintext: string | Buffer, aad: string): string {
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const body = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);
  return `${VERSION}.${iv.toString('base64url')}.${body.toString('base64url')}`;
}

export function openBytes(key: Buffer, sealed: string, aad: string): Buffer {
  const parts = sealed.split('.');
  if (parts.length !== 3 || parts[0] !== VERSION) throw new DecryptError();
  const iv = Buffer.from(parts[1], 'base64url');
  const body = Buffer.from(parts[2], 'base64url');
  if (iv.length !== IV_BYTES || body.length < TAG_BYTES) throw new DecryptError();
  try {
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
    decipher.setAAD(Buffer.from(aad, 'utf8'));
    decipher.setAuthTag(body.subarray(body.length - TAG_BYTES));
    return Buffer.concat([decipher.update(body.subarray(0, body.length - TAG_BYTES)), decipher.final()]);
  } catch {
    throw new DecryptError();
  }
}

export const open = (key: Buffer, sealed: string, aad: string) => openBytes(key, sealed, aad).toString('utf8');
