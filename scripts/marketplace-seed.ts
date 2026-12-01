// npm run marketplace:seed — replaces the seed users' sample listings with
// three fresh ones: one with a placeholder photo, one free, one sold. For
// demos and user tests. Run npm run db:seed first (it creates the test users
// and runs the migrations).
//
// Dev and preview databases only. It uses db:seed's own check (SEED_ALLOWED=1,
// not production, not PRODUCTION_DATABASE_HOST), and against any database
// that isn't on this machine it also needs that host named:
// MARKETPLACE_SEED_ALLOW_HOST=<host>. Listings not labeled as samples are
// never touched.
//
// The photo is uploaded only when BLOB_READ_WRITE_TOKEN is set. Without it the
// app keeps photos in its own memory, which this script can't reach, so the
// sample is saved without a photo.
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
  const { created, withPhoto } = await seedListings(db, { photos: blobConfigured() ? getPhotoStore() : null });
  console.log(`Seeded ${created} sample listings (${db.kind === 'pg' ? 'DATABASE_URL' : 'local PGlite in .data/'}).`);
  if (!withPhoto) console.log('No sample photo: BLOB_READ_WRITE_TOKEN is not set, so the desk listing has no photo.');
} finally {
  await closeDb();
}
