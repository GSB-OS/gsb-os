// Per-student encryption (foundation). How it works:
//
// - Every student has their own random 256-bit data key. It's stored in their
//   users row (users.data_key), encrypted with the master key from the
//   environment, so the database alone can't read it.
// - Each sensitive field is encrypted on its own with the owner's data key
//   (AES-256-GCM), bound to the owner's id and the field name.
// - Deleting a student's users row deletes their data key, so anything still
//   encrypted with it can never be read again.
// - Emails also get a keyed hash (emailIndex) so sign-in can find an account
//   without the email being stored in readable form.
//
// For modules: to encrypt a student's own data, get their cipher and name
// the field "<table>.<column>":
//
//   const cipher = await getUserCipher(db, user.id);
//   const stored = cipher.encrypt('rides.notes', notes);   // save `stored`
//   const notes = cipher.decrypt('rides.notes', row.notes); // when reading
//
// Encrypted columns can't be searched, sorted or compared in SQL, so only
// encrypt text that's displayed, not what you filter on.

import crypto from 'node:crypto';
import type { Db } from '../db/db.ts';
import { DecryptError, open, openBytes, seal } from './cipher.ts';
import { getKeys, type MasterKey } from './keys.ts';

export { DecryptError } from './cipher.ts';
export { KeyConfigError } from './keys.ts';

export type UserCipher = {
  readonly userId: number;
  /** Encrypts `value` for this student. `field` names where it's stored, e.g. "rides.notes". */
  encrypt(field: string, value: string): string;
  /** Reverses encrypt(); `field` must match. Throws DecryptError if the value doesn't belong here. */
  decrypt(field: string, stored: string): string;
};

const fieldAad = (userId: number, field: string) => `gsb-os|user:${userId}|${field}`;
const dataKeyAad = (userId: number) => `gsb-os|users.data_key|user:${userId}`;

function cipherFor(userId: number, dataKey: Buffer): UserCipher {
  return {
    userId,
    encrypt: (field, value) => seal(dataKey, value, fieldAad(userId, field)),
    decrypt: (field, stored) => open(dataKey, stored, fieldAad(userId, field)),
  };
}

/** A new data key for a student: `wrapped` goes in users.data_key. */
export function newUserKey(userId: number): { wrapped: string; cipher: UserCipher } {
  const dataKey = crypto.randomBytes(32);
  return { wrapped: wrapDataKey(userId, dataKey), cipher: cipherFor(userId, dataKey) };
}

/** The cipher for a student, from the users.data_key value already loaded. */
export function userCipherFromWrapped(userId: number, wrapped: string): UserCipher {
  return cipherFor(userId, unwrapDataKey(userId, wrapped));
}

/** The cipher for one student, or null if they have no account. */
export async function getUserCipher(db: Db, userId: number): Promise<UserCipher | null> {
  return (await getUserCiphers(db, [userId])).get(userId) ?? null;
}

/** Ciphers for several students at once (one query). Ids with no account are left out. */
export async function getUserCiphers(db: Db, ids: number[]): Promise<Map<number, UserCipher>> {
  if (ids.length === 0) return new Map();
  const rows = await db.query<{ id: number; data_key: string | null }>(
    'select id, data_key from users where id = any($1)',
    [[...new Set(ids)]],
  );
  return new Map(rows.filter((r) => r.data_key).map((r) => [r.id, userCipherFromWrapped(r.id, r.data_key!)]));
}

/** Keyed hash of a normalized email, for users.email_hash lookups. */
export function emailIndex(normalizedEmail: string): string {
  return crypto.createHmac('sha256', getKeys().emailIndex).update(normalizedEmail, 'utf8').digest('hex');
}

// users.data_key is "<master key id>.<sealed data key>", so a key encrypted
// under an older master key can still be found and re-encrypted.

function wrapDataKey(userId: number, dataKey: Buffer): string {
  const { master } = getKeys();
  return `${master.id}.${seal(master.key, dataKey, dataKeyAad(userId))}`;
}

function unwrapDataKey(userId: number, wrapped: string): Buffer {
  const dot = wrapped.indexOf('.');
  const master = findMasterKey(wrapped.slice(0, dot));
  if (dot < 0 || !master) throw new DecryptError();
  return openBytes(master.key, wrapped.slice(dot + 1), dataKeyAad(userId));
}

function findMasterKey(id: string): MasterKey | undefined {
  const { master, previous } = getKeys();
  return [master, ...previous].find((k) => k.id === id);
}

/** True if this users.data_key is encrypted under an older master key. */
export const needsRewrap = (wrapped: string) => !wrapped.startsWith(`${getKeys().master.id}.`);

/** Re-encrypts a data key under the current master key (key rotation). */
export const rewrapDataKey = (userId: number, wrapped: string) => wrapDataKey(userId, unwrapDataKey(userId, wrapped));
