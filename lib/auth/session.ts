// Database sessions, as in A10: a random token goes in the student's cookie
// and only its SHA-256 is stored, so a copy of the database can't be used to
// sign in. Every function takes the database, so tests can pass PGlite.

import crypto from 'node:crypto';
import type { Db } from '../db/db.ts';
import type { User } from '../types.ts';
import { decodeUser, USER_COLUMNS, type UserRow } from '../db/users.ts';

export const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;

export const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

/** Starts a session and returns the token for the cookie. Also clears expired sessions. */
export async function createSession(
  db: Db,
  userId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<{ token: string; expiresAt: Date }> {
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  await db.query('delete from sessions where expires_at <= $1', [now]);
  await db.query('insert into sessions (token_hash, user_id, expires_at) values ($1, $2, $3)', [
    hashToken(token),
    userId,
    expiresAt,
  ]);
  return { token, expiresAt };
}

/** The user this token belongs to, or null if it's unknown or expired. */
export async function findSessionUser(
  db: Db,
  token: string | undefined,
  { now = new Date() }: { now?: Date } = {},
): Promise<User | null> {
  if (!token) return null;
  const rows = await db.query<UserRow>(
    `select ${USER_COLUMNS}
       from sessions s join users u on u.id = s.user_id
      where s.token_hash = $1 and s.expires_at > $2`,
    [hashToken(token), now],
  );
  return rows[0] ? decodeUser(rows[0]) : null;
}

/** Ends one session (sign out). */
export async function deleteSession(db: Db, token: string | undefined): Promise<void> {
  if (token) await db.query('delete from sessions where token_hash = $1', [hashToken(token)]);
}
