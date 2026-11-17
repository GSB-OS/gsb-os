// npm run rideshare:seed — replaces the seed users' rides with six sample
// ones dated from today, for demos and user tests. Run npm run db:seed first
// (it creates the test users and runs the migrations).
//
// Dev and preview databases only (audit RS-04). It refuses to run with
// NODE_ENV=production, and against any database that isn't on this machine
// unless you name its host: RIDESHARE_SEED_ALLOW_HOST=<host>. Rides posted by
// real students are never touched.
import { closeDb, getDb } from '../lib/rideshare/foundation.ts';
import { migrate } from '../lib/db/migrate.ts';
import { usingEnvironmentKey } from '../lib/rideshare/crypto.ts';
import { seedRides } from '../lib/rideshare/seed.ts';

if (process.env.NODE_ENV === 'production') {
  console.error('rideshare:seed is for dev and preview databases. Unset NODE_ENV=production to run it.');
  process.exit(1);
}

const url = process.env.DATABASE_URL;
if (url) {
  const host = new URL(url).hostname;
  const local = ['localhost', '127.0.0.1', '::1'].includes(host);
  if (!local && process.env.RIDESHARE_SEED_ALLOW_HOST !== host) {
    console.error(`DATABASE_URL points at ${host}. If it's a dev or preview database, run again with RIDESHARE_SEED_ALLOW_HOST=${host}.`);
    process.exit(1);
  }
  if (!local && !usingEnvironmentKey()) {
    console.error("Set that environment's RIDESHARE_ENCRYPTION_KEY first, or the app there won't be able to read these rides.");
    process.exit(1);
  }
}

const db = await getDb();
try {
  await migrate(db);
  const n = await seedRides(db);
  console.log(`Seeded ${n} sample rides (${db.kind === 'pg' ? 'DATABASE_URL' : 'local PGlite in .data/'}).`);
} finally {
  await closeDb();
}
