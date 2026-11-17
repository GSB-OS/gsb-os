// The one place Marketplace code gets foundation features from (same pattern
// as lib/events/foundation.ts).

export { currentUser, requireUser } from '../auth/index.ts';
export type { User } from '../types.ts';
export { getDb, type Db } from '../db/db.ts';
export { getUserNames, getContactEmails } from '../db/directory.ts';
