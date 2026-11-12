// TEMPORARY: replace when the foundation lands (its migration tool and shared seed script).
// npm run db:seed — runs any pending migrations, then fills the database with
// the stand-in test users and groups and the five Events seed events. Safe to
// run again; events are replaced with fresh ones dated from today.
import { closeDb, getDb } from '../lib/dev-stubs/db.ts';
import { migrate } from '../lib/dev-stubs/migrate.ts';
import { seedUsersAndGroups } from '../lib/dev-stubs/seed.ts';
import { seedEvents } from '../lib/events/seed.ts';

const db = await getDb();
try {
  await migrate(db);
  await seedUsersAndGroups(db);
  await seedEvents(db);
  const [{ n }] = await db.query<{ n: number }>('select count(*)::int as n from events');
  console.log(`Seeded test users, groups and ${n} events (${db.kind === 'pg' ? 'DATABASE_URL' : 'local PGlite in .data/'}).`);
} finally {
  await closeDb();
}
