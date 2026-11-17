// The one place Events code gets foundation features from: the database,
// the signed-in user and their role, users' names, groups and who leads
// them, and the seeded users and groups.

export { getDb, closeDb, wrapPglite, type Db } from '../db/db.ts';
export { currentUser } from '../auth/index.ts';
export type { User, Role } from '../types.ts';
export { listGroups, listGroupsLedBy, leadsGroup, getGroup, getUserNames, type Group } from '../db/directory.ts';
export { seedUserIds, seedGroupIds } from '../db/seed.ts';
