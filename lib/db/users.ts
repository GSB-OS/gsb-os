// Reading and writing the users table (foundation). The only code that sees
// users.email_enc, users.name_enc and users.data_key: everything else gets a
// decrypted User from here. Modules use lib/db/directory.ts instead.

import type { Db } from './db.ts';
import type { Role, User } from '../types.ts';
import { emailIndex, newUserKey, rewrapDataKey, needsRewrap, userCipherFromWrapped } from '../crypto/index.ts';
import { storedEmailForms } from '../auth/email.ts';

export const EMAIL_FIELD = 'users.email';
export const NAME_FIELD = 'users.name';

/** The columns decodeUser() needs, for `select ${USER_COLUMNS} from users u`. */
export const USER_COLUMNS = 'u.id, u.role, u.data_key, u.email_enc, u.name_enc';

export type UserRow = { id: number; role: Role; data_key: string; email_enc: string; name_enc: string };

/** A users row (USER_COLUMNS) as a User, decrypted. */
export function decodeUser(row: UserRow): User {
  const cipher = userCipherFromWrapped(row.id, row.data_key);
  return {
    id: row.id,
    email: cipher.decrypt(EMAIL_FIELD, row.email_enc),
    name: cipher.decrypt(NAME_FIELD, row.name_enc),
    role: row.role,
  };
}

/**
 * Creates a user with a new data key and their email and name encrypted.
 * `email` must already be in canonical form and checked (lib/auth/email.ts).
 * `seeded` marks a user the seed script created (lib/db/seed.ts).
 * `emailVerified` marks the address as already proved (seed users). Without
 * it the account starts unverified and can't sign in until the student opens
 * the link sign-up emails them (lib/auth/verification.ts).
 * Throws Postgres error 23505 if the email already has an account.
 */
export async function insertUser(
  db: Db,
  u: { email: string; name: string; role: Role; passwordHash: string | null; seeded?: boolean; emailVerified?: boolean },
): Promise<User> {
  // The id is part of what each value is bound to, so take it first.
  const [{ id }] = await db.query<{ id: number }>("select nextval(pg_get_serial_sequence('users', 'id'))::int as id");
  const { wrapped, cipher } = newUserKey(id);
  await db.query(
    `insert into users (id, email_hash, email_enc, name_enc, data_key, role, password_hash, seeded, email_verified_at)
     overriding system value values ($1, $2, $3, $4, $5, $6, $7, $8, case when $9::boolean then now() end)`,
    [
      id,
      emailIndex(u.email),
      cipher.encrypt(EMAIL_FIELD, u.email),
      cipher.encrypt(NAME_FIELD, u.name),
      wrapped,
      u.role,
      u.passwordHash,
      u.seeded ?? false,
      u.emailVerified ?? false,
    ],
  );
  return { id, email: u.email, name: u.name, role: u.role };
}

/** Changes a user's name, encrypted with their own key. */
export async function updateUserName(db: Db, id: number, name: string): Promise<void> {
  const [row] = await db.query<{ data_key: string }>('select data_key from users where id = $1', [id]);
  if (!row) return;
  const cipher = userCipherFromWrapped(id, row.data_key);
  await db.query('update users set name_enc = $2 where id = $1', [id, cipher.encrypt(NAME_FIELD, name)]);
}

/**
 * The users.email_hash values an account for this email may have, canonical
 * form first. Older accounts were hashed from the address as typed, so a GSB
 * student's may be under name@gsb.stanford.edu (see storedEmailForms).
 */
export const emailHashes = (email: string): string[] => storedEmailForms(email).map(emailIndex);

/** The row whose email_hash comes first in `hashes`, or undefined. */
export function firstByHash<T extends { email_hash: string }>(rows: T[], hashes: string[]): T | undefined {
  for (const hash of hashes) {
    const row = rows.find((r) => r.email_hash === hash);
    if (row) return row;
  }
  return undefined;
}

/**
 * The user with this email, plus their password hash and whether they've
 * proved they own the address, or null. Looks up every form of the address in
 * one query, and if more than one has an account, the canonical one wins.
 */
export async function findUserByEmail(
  db: Db,
  email: string,
): Promise<(User & { passwordHash: string | null; emailVerified: boolean }) | null> {
  const hashes = emailHashes(email);
  const rows = await db.query<UserRow & { email_hash: string; password_hash: string | null; email_verified_at: Date | null }>(
    `select ${USER_COLUMNS}, u.email_hash, u.password_hash, u.email_verified_at from users u where u.email_hash = any($1)`,
    [hashes],
  );
  const row = firstByHash(rows, hashes);
  return row ? { ...decodeUser(row), passwordHash: row.password_hash, emailVerified: row.email_verified_at !== null } : null;
}

/**
 * Brings existing rows up to date; `npm run db:migrate` runs it after the SQL
 * migrations. Encrypts rows that still have a plain email and name (from
 * before migration 002), and re-encrypts data keys still under an older
 * master key (after a key rotation). Safe to run again.
 */
export async function encryptExistingUsers(db: Db): Promise<{ encrypted: number; rewrapped: number }> {
  const applied = await db.query("select 1 from schema_migrations where name = 'db/migrations/foundation/002_encrypt_user_fields.sql'");
  if (applied.length === 0) return { encrypted: 0, rewrapped: 0 };

  const plain = await db.query<{ id: number; email: string; name: string }>(
    'select id, email, name from users where data_key is null order by id',
  );
  for (const r of plain) {
    const email = r.email.trim().toLowerCase();
    const { wrapped, cipher } = newUserKey(r.id);
    await db.query(
      `update users set email_hash = $2, email_enc = $3, name_enc = $4, data_key = $5, email = null, name = null
        where id = $1 and data_key is null`,
      [r.id, emailIndex(email), cipher.encrypt(EMAIL_FIELD, email), cipher.encrypt(NAME_FIELD, r.name), wrapped],
    );
  }

  let rewrapped = 0;
  const keyed = await db.query<{ id: number; data_key: string }>('select id, data_key from users where data_key is not null');
  for (const r of keyed) {
    if (!needsRewrap(r.data_key)) continue;
    await db.query('update users set data_key = $2 where id = $1 and data_key = $3', [r.id, rewrapDataKey(r.id, r.data_key), r.data_key]);
    rewrapped++;
  }
  return { encrypted: plain.length, rewrapped };
}
