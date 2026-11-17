// The one place Events code gets foundation features from: the database,
// the signed-in user and their role, users' names, groups, and the seeded
// users and groups.

export { getDb, closeDb, wrapPglite, type Db } from '../db/db.ts';
export { currentUser } from '../auth/index.ts';
export type { User, Role } from '../types.ts';
export { listGroups, getGroup, getUserNames, type Group } from '../db/directory.ts';
export { seedUserIds, seedGroupIds } from '../db/seed.ts';

// --- Users by role, for the admin's group leaders page ----------------------
//
// The foundation's directory (lib/db/directory.ts) has no lookup by role yet,
// so Events reads it here, in its one adapter file: ids, names and roles
// only, never emails. Move these to lib/db/directory.ts when the foundation
// adds them; nothing else in Events has to change.

import type { Db as DirectoryDb } from '../db/db.ts';
import type { Role as DirectoryRole } from '../types.ts';

/** Users with this role, by name: `{ id, name }` only. */
export async function listUsersWithRole(db: DirectoryDb, role: DirectoryRole): Promise<{ id: number; name: string }[]> {
  return db.query<{ id: number; name: string }>('select id, name from users where role = $1 order by name, id', [role]);
}

/** One user's role, or null if there's no such user. */
export async function getUserRole(db: DirectoryDb, id: number): Promise<DirectoryRole | null> {
  const rows = await db.query<{ role: DirectoryRole }>('select role from users where id = $1', [id]);
  return rows[0]?.role ?? null;
}
