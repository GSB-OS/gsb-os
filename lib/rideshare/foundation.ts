// The one place Rideshare code gets foundation features from (same pattern
// as lib/events/foundation.ts): the database, the signed-in user, and the
// names and Stanford emails of riders.

import type { Db } from '../db/db.ts';

export { getDb, closeDb, wrapPglite, type Db } from '../db/db.ts';
export { currentUser, requireUser } from '../auth/index.ts';
export type { User, Role } from '../types.ts';
export { seedUserIds } from '../db/seed.ts';
export { getUserNames } from '../db/directory.ts';

export type Contact = { id: number; name: string; email: string };

/**
 * Names and Stanford emails of riders, by id. Only call this for the members
 * of a ride, to show to other members of the same ride (docs/modules/rideshare.md,
 * "Data rules"): it's the one Rideshare query that reads emails.
 *
 * lib/db/directory.ts deliberately returns names only, so this lives here
 * rather than there. If another module needs emails too, move it into the
 * directory (a shared change: ask Yerbatyr first).
 */
export async function getContacts(db: Db, ids: number[]): Promise<Map<number, Contact>> {
  if (ids.length === 0) return new Map();
  const rows = await db.query<Contact>('select id, name, email from users where id = any($1)', [ids]);
  return new Map(rows.map((r) => [r.id, r]));
}

