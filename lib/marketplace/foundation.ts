// The one place Marketplace code gets foundation features from (same pattern
// as lib/events/foundation.ts).

export { currentUser, requireUser } from '../auth/index.ts';
export type { User } from '../types.ts';
export { closeDb, getDb, type Db } from '../db/db.ts';
export { getUserNames, getContactEmails } from '../db/directory.ts';
// Seed users and the seed's safety check, for the sample listings (seed.ts).
export { seedRefusal, seedUserIds } from '../db/seed.ts';
// Accounts for the sample sellers on production (sample-sellers.ts).
export { emailHashes, firstByHash, insertUser } from '../db/users.ts';
