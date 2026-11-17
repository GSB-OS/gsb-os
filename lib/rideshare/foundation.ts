// The one place Rideshare code gets foundation features from (same pattern
// as lib/events/foundation.ts): the database, the signed-in user, and the
// names and Stanford emails of riders.
//
// Names and emails are encrypted per student (lib/crypto, #73), so the plain
// users.name and users.email columns are empty: read them only through
// lib/db/directory.ts, never from the users table.
//
// Call getContactEmails() only for the members of a ride, to show to other
// members of the same ride (docs/modules/rideshare.md, "Data rules"): it's the
// one Rideshare lookup that reads emails.

export { getDb, closeDb, wrapPglite, type Db } from '../db/db.ts';
export { currentUser, requireUser } from '../auth/index.ts';
export type { User, Role } from '../types.ts';
export { seedUserIds } from '../db/seed.ts';
export { getUserNames, getContactEmails } from '../db/directory.ts';
