// The one place Announcements code gets foundation features from (same
// pattern as lib/events/foundation.ts).

export { getDb, type Db } from '../db/db.ts';
export { currentUser, requireUser } from '../auth/index.ts';
export type { User, Role } from '../types.ts';
export { listGroups, getGroup, getUserNames, listGroupsWithSlugs, getGroupBySlug, type Group, type GroupWithSlug } from '../db/directory.ts';
export { seedUserIds, seedGroupIds } from '../db/seed.ts';
