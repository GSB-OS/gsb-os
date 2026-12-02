// Runs in vercel-build, after the migrations: puts the Marketplace sample
// listings (lib/marketplace/seed.ts) on production and preview databases, so
// the Marketplace never looks empty. Each build replaces them, so their
// "posted 2 days ago" stays fresh. They belong to the sample sellers
// (lib/marketplace/sample-sellers.ts), made-up accounts nobody can sign in to.
// Every sample is labeled: a Sample chip in the grid, and a note instead of
// Contact seller on its page.
//
// MARKETPLACE_SAMPLES=off removes them on the next build instead.
// Only on Vercel (VERCEL_ENV production or preview); elsewhere it does
// nothing, and npm run marketplace:seed is the dev tool. The photos are
// static files in public/marketplace-samples/, so no Blob operations.
//
// It never fails the build: if anything goes wrong it says so in the build
// log and the deploy goes on without fresh samples.
import { closeDb, getDb } from '../lib/marketplace/foundation.ts';
import { ensureSampleSellers } from '../lib/marketplace/sample-sellers.ts';
import { removeSampleListings, seedListings } from '../lib/marketplace/seed.ts';

const env = process.env.VERCEL_ENV;
if (env !== 'production' && env !== 'preview') {
  console.log('Marketplace samples: skipped (only on Vercel production and preview builds).');
} else {
  try {
    const db = await getDb();
    const sellers = await ensureSampleSellers(db);
    if (process.env.MARKETPLACE_SAMPLES === 'off') {
      const removed = await removeSampleListings(db, Object.values(sellers));
      console.log(`Marketplace samples: MARKETPLACE_SAMPLES=off, removed ${removed}.`);
    } else {
      const { created } = await seedListings(db, { sellers });
      console.log(`Marketplace samples: ${created} sample listings on ${env}.`);
    }
  } catch (e) {
    console.error(`Marketplace samples: skipped, the build goes on without them. ${e instanceof Error ? e.message : e}`);
  } finally {
    await closeDb().catch(() => {});
  }
}
