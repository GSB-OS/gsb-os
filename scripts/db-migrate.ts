// npm run db:migrate — applies the database migrations that haven't run yet,
// then encrypts any users rows that still need it. Uses DATABASE_URL from
// .env.local if it's set, otherwise the local PGlite database in .data/.
//
// On Vercel it runs before every build (the vercel-build script), against the
// database the Neon integration connected to that environment. Migrations use
// Neon's direct connection (DATABASE_URL_UNPOOLED) when it's there.
import { closeDb, getDb } from '../lib/db/db.ts';
import { migrate } from '../lib/db/migrate.ts';

if (process.env.DATABASE_URL_UNPOOLED) process.env.DATABASE_URL = process.env.DATABASE_URL_UNPOOLED;

const db = await getDb();
try {
  const applied = await migrate(db);
  console.log(applied.length ? `Applied:\n  ${applied.join('\n  ')}` : 'Already up to date.');
  console.log(`Database: ${db.kind === 'pg' ? 'DATABASE_URL' : 'local PGlite in .data/'}`);
} finally {
  await closeDb();
}
