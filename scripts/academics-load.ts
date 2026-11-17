// npm run academics:load runs any pending migrations, then loads the
// Academics course data (catalog, sections, professors, evaluation aggregates,
// comment counts and summaries, syllabus facts, lottery rounds, GSBGEN 390
// sponsors) from the files committed in data/academics/ and
// prototype/data/academics/. It's safe to run again. Courses keep their ids,
// and student reviews and tips are never touched.
//
// A separate step from `npm run db:seed`. Uses DATABASE_URL from .env.local
// if it's set, otherwise the local PGlite database in .data/.
import { closeDb, getDb } from '../lib/db/db.ts';
import { migrate } from '../lib/db/migrate.ts';
import { loadAcademics } from '../lib/academics/load.ts';

const db = await getDb();
try {
  await migrate(db);
  const counts = await loadAcademics(db);
  const width = Math.max(...counts.map((c) => c.table.length));
  console.log('Loaded Academics data:');
  for (const c of counts) console.log(`  ${c.table.padEnd(width)}  ${String(c.rows).padStart(5)}`);
  console.log(`Database: ${db.kind === 'pg' ? 'DATABASE_URL' : 'local PGlite in .data/'}`);
} finally {
  await closeDb();
}
