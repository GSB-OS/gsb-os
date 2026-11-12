// TEMPORARY: replace when the foundation lands (its migration tool and shared seed script).
// npm run db:migrate — applies the database migrations that haven't run yet.
// Uses DATABASE_URL from .env.local if it's set, otherwise the local PGlite
// database in .data/.
import { closeDb, getDb } from '../lib/dev-stubs/db.ts';
import { migrate } from '../lib/dev-stubs/migrate.ts';

const db = await getDb();
try {
  const applied = await migrate(db);
  console.log(applied.length ? `Applied:\n  ${applied.join('\n  ')}` : 'Already up to date.');
  console.log(`Database: ${db.kind === 'pg' ? 'DATABASE_URL' : 'local PGlite in .data/'}`);
} finally {
  await closeDb();
}
