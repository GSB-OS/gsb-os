// The GSB OS account for someone Google has just identified (issue #127).

import type { Db } from '../db/db.ts';
import type { User } from '../types.ts';
import { findUserByEmail, insertUser } from '../db/users.ts';
import { canonicalEmail } from './email.ts';
import type { GoogleIdentity } from './google.ts';
import { NAME_MAX } from './limits.ts';
import { revokeUserSessions } from './session.ts';

/**
 * Finds the account for this address, or creates a student account for it.
 * The caller starts the session.
 *
 * If the account still has a password, it's deleted and every session ends.
 * Until now nobody had to prove they owned the address (SA-02), so someone
 * else may have set that password. From here on only the address's owner can
 * sign in. The role and everything in the account stay as they were.
 */
export async function accountForGoogle(db: Db, identity: GoogleIdentity): Promise<User> {
  const existing = await claim(db, identity.email);
  if (existing) return existing;
  try {
    return await insertUser(db, {
      email: canonicalEmail(identity.email),
      name: identity.name.slice(0, NAME_MAX),
      role: 'student',
      passwordHash: null,
    });
  } catch (e) {
    // 23505: another tab created it between the lookup and the insert.
    if ((e as { code?: string }).code !== '23505') throw e;
    const user = await claim(db, identity.email);
    if (!user) throw e;
    return user;
  }
}

async function claim(db: Db, email: string): Promise<User | null> {
  return db.transaction(async (tx) => {
    const row = await findUserByEmail(tx, email);
    if (!row) return null;
    if (row.passwordHash) {
      await tx.query('update users set password_hash = null where id = $1', [row.id]);
      await revokeUserSessions(tx, row.id);
    }
    return { id: row.id, email: row.email, name: row.name, role: row.role };
  });
}

/** True if this account signs in with a password (and hasn't used Google yet). */
export async function hasPassword(db: Db, userId: number): Promise<boolean> {
  const [row] = await db.query<{ has: boolean }>('select password_hash is not null as has from users where id = $1', [userId]);
  return !!row?.has;
}
