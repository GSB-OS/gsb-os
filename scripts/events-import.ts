// npm run events:import — runs the daily Events import once (see
// lib/events/import/run.ts). Uses DATABASE_URL from .env.local if it's set,
// otherwise the local PGlite database in .data/. Run npm run db:migrate
// first if the database is older than migration 002.
import { closeDb, getDb } from '../lib/events/foundation.ts';
import { runImport } from '../lib/events/import/run.ts';

const db = await getDb();
try {
  const [{ ready }] = await db.query<{ ready: boolean }>(
    `select exists (select 1 from information_schema.columns
                     where table_name = 'events' and column_name = 'source') as ready`,
  );
  if (!ready) {
    console.error('The events table has no source column yet. Run npm run db:migrate, then try again.');
    process.exitCode = 1;
  } else {
    console.log(`Importing events into ${db.kind === 'pg' ? 'DATABASE_URL' : 'local PGlite in .data/'}…`);
    const summary = await runImport(db);
    if (summary.sources.some((s) => s.status === 'failed')) process.exitCode = 1;
  }
} finally {
  await closeDb();
}
