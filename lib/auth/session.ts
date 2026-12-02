// Database sessions, as in A10: a random token goes in the student's cookie
// and only its SHA-256 is stored, so a copy of the database can't be used to
// sign in. Every function takes the database, so tests can pass PGlite.
//
// A session ends 14 days after sign-in, or sooner if it goes unused for 7
// days (issue #51). last_seen_at is updated at most once an hour, so a busy
// page doesn't write to the database on every request.

import crypto from 'node:crypto';
import type { Db } from '../db/db.ts';
import type { Role, User } from '../types.ts';
import { decodeUser, USER_COLUMNS, type UserRow } from '../db/users.ts';

export const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;
export const IDLE_TIMEOUT_MS = 7 * 24 * 60 * 60 * 1000;
export const TOUCH_INTERVAL_MS = 60 * 60 * 1000;

export const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

/** Deletes sessions that have expired or gone unused for too long. */
export async function deleteStaleSessions(db: Db, { now = new Date() }: { now?: Date } = {}): Promise<void> {
  await db.query('delete from sessions where expires_at <= $1 or last_seen_at <= $2', [
    now,
    new Date(now.getTime() - IDLE_TIMEOUT_MS),
  ]);
}

/** Starts a session and returns the token for the cookie. Also clears stale sessions. */
export async function createSession(
  db: Db,
  userId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<{ token: string; expiresAt: Date }> {
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  await deleteStaleSessions(db, { now });
  await db.query('insert into sessions (token_hash, user_id, expires_at, last_seen_at) values ($1, $2, $3, $4)', [
    hashToken(token),
    userId,
    expiresAt,
    now,
  ]);
  return { token, expiresAt };
}

/**
 * The user this token belongs to, or null if it's unknown, expired or idle.
 * Marks the session as used if it wasn't in the last hour, and then also
 * clears stale sessions, so they go away even when nobody signs in.
 *
 * `googleOnly`: ignores sessions of accounts that still have a password. Those
 * were made before Google was the only way in, when nobody had to prove they
 * owned the address (SA-02). Signing in with Google removes the password.
 */
export async function findSessionUser(
  db: Db,
  token: string | undefined,
  { now = new Date(), googleOnly = false }: { now?: Date; googleOnly?: boolean } = {},
): Promise<User | null> {
  if (!token) return null;
  const tokenHash = hashToken(token);
  const rows = await db.query<UserRow & { last_seen_at: Date }>(
    `select ${USER_COLUMNS}, s.last_seen_at
       from sessions s join users u on u.id = s.user_id
      where s.token_hash = $1 and s.expires_at > $2 and s.last_seen_at > $3
        and (u.password_hash is null or not $4::boolean)`,
    [tokenHash, now, new Date(now.getTime() - IDLE_TIMEOUT_MS), googleOnly],
  );
  const row = rows[0];
  if (!row) return null;
  if (new Date(row.last_seen_at).getTime() <= now.getTime() - TOUCH_INTERVAL_MS) {
    await db.query('update sessions set last_seen_at = $2 where token_hash = $1', [tokenHash, now]);
    await deleteStaleSessions(db, { now });
  }
  return decodeUser(row);
}

/** How long after signing in a student can still confirm something like deleting their account. */
export const RECENT_SIGN_IN_MS = 10 * 60 * 1000;

/** True if this session was started in the last 10 minutes. */
export async function isRecentSession(
  db: Db,
  token: string | undefined,
  { now = new Date() }: { now?: Date } = {},
): Promise<boolean> {
  if (!token) return false;
  const rows = await db.query('select 1 from sessions where token_hash = $1 and created_at >= $2', [
    hashToken(token),
    new Date(now.getTime() - RECENT_SIGN_IN_MS),
  ]);
  return rows.length > 0;
}

/** Ends one session (sign out). */
export async function deleteSession(db: Db, token: string | undefined): Promise<void> {
  if (token) await db.query('delete from sessions where token_hash = $1', [hashToken(token)]);
}

/** Ends every session a user has, on every device. */
export async function revokeUserSessions(db: Db, userId: number): Promise<void> {
  await db.query('delete from sessions where user_id = $1', [userId]);
}

const ROLE_RANK: Record<Role, number> = { student: 0, group_leader: 1, admin: 2 };

/** True if going from `from` to `to` takes permissions away. */
export const isRoleLowered = (from: Role, to: Role) => ROLE_RANK[to] < ROLE_RANK[from];

/**
 * Changes a user's role. If that lowers it, every session they have ends, so
 * a device left signed in can't keep using the old role's pages. There's no
 * role-change page yet. Call this from it when there is.
 */
export async function setUserRole(db: Db, userId: number, role: Role): Promise<void> {
  const [old] = await db.query<{ role: Role }>('select role from users where id = $1', [userId]);
  if (!old) return;
  await db.query('update users set role = $2 where id = $1', [userId, role]);
  if (isRoleLowered(old.role, role)) await revokeUserSessions(db, userId);
}

/**
 * Stores a new password hash for a user and ends every session they have, so
 * a stolen session doesn't outlive the password change. There's no
 * password-change page yet. Call this from it when there is.
 */
export async function setPasswordHash(db: Db, userId: number, passwordHash: string): Promise<void> {
  await db.query('update users set password_hash = $2 where id = $1', [userId, passwordHash]);
  await revokeUserSessions(db, userId);
}
