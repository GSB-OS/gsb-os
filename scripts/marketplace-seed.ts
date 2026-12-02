// npm run marketplace:seed: replaces the seed users' sample listings with
// about 50 fresh ones (lib/marketplace/seed.ts), each with its photo from
// public/marketplace-samples/. For demos and user tests. Run npm run db:seed
// first (it creates the test users and runs the migrations).
//
// Dev and preview databases only. It uses db:seed's own check (SEED_ALLOWED=1,
// not production, not PRODUCTION_DATABASE_HOST), and against any database
// that isn't on this machine it also needs that host named:
// MARKETPLACE_SEED_ALLOW_HOST=<host>. Listings not labeled as samples are
// never touched. With BLOB_READ_WRITE_TOKEN set, it also deletes the Blob
// photos that older versions of the seed uploaded.
import { closeDb, getDb, seedRefusal } from '../lib/marketplace/foundation.ts';
import { migrate } from '../lib/db/migrate.ts';
import { blobConfigured, getPhotoStore } from '../lib/marketplace/photos.ts';
import { seedListings } from '../lib/marketplace/seed.ts';

const refusal = seedRefusal();
if (refusal) {
  console.error(refusal.replaceAll('db:seed', 'marketplace:seed'));
  process.exit(1);
}

const url = process.env.DATABASE_URL;
if (url) {
  const host = new URL(url).hostname;
  const local = ['localhost', '127.0.0.1', '::1'].includes(host);
  if (!local && process.env.MARKETPLACE_SEED_ALLOW_HOST !== host) {
    console.error(`DATABASE_URL points at ${host}. If it's a dev or preview database, run again with MARKETPLACE_SEED_ALLOW_HOST=${host}.`);
    process.exit(1);
  }
}

const db = await getDb();
try {
  await migrate(db);
  const { created } = await seedListings(db, { photos: blobConfigured() ? getPhotoStore() : null });
  console.log(`Seeded ${created} sample listings (${db.kind === 'pg' ? 'DATABASE_URL' : 'local PGlite in .data/'}).`);
} finally {
  await closeDb();
}
