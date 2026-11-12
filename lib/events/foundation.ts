// The one place Events code gets foundation features from: the database,
// the signed-in user and their role, users' names, groups, and the seeded
// users and groups.
//
// Today these come from stand-ins in lib/dev-stubs/. When the foundation
// lands, point these exports at the real modules (lib/db, lib/auth, the shared
// seed script and lib/types.ts) and nothing else in Events has to change.

export { getDb, closeDb, wrapPglite, type Db } from '../dev-stubs/db.ts';
export { currentUser, type User } from '../dev-stubs/current-user.ts';
export type { Role } from '../dev-stubs/seed-data.ts';
export { listGroups, getGroup, getUserNames, type Group } from '../dev-stubs/directory.ts';
export { seedUserIds, seedGroupIds } from '../dev-stubs/seed.ts';
