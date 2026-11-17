// The one place Announcements code gets foundation features from (same
// pattern as lib/events/foundation.ts): the database, the signed-in student
// and their role, groups, and the seeded users and groups.

export { getDb, wrapPglite, type Db } from '../db/db.ts';
export { currentUser, requireUser } from '../auth/index.ts';
export type { User, Role } from '../types.ts';
export { listGroups, getGroup, type Group } from '../db/directory.ts';
export { seedUserIds, seedGroupIds } from '../db/seed.ts';
