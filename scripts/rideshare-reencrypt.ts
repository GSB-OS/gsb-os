// npm run rideshare:reencrypt — after rotating RIDESHARE_ENCRYPTION_KEY,
// re-encrypts every stored Rideshare value under the new key.
//
//   1. Set RIDESHARE_ENCRYPTION_KEY_PREVIOUS to the old key and
//      RIDESHARE_ENCRYPTION_KEY to a new one (openssl rand -hex 32), in
//      .env.local for your dev database or in Vercel for preview/production.
//   2. Run this with both set, against that environment's DATABASE_URL.
//   3. Check the key id it prints matches the one the deployed app logs
//      (or run it with the exact values from Vercel), and that it reports 0
//      left. Only then remove RIDESHARE_ENCRYPTION_KEY_PREVIOUS.
//
// Refuses to run without both keys set explicitly, so it can never
// re-encrypt real data under a laptop's dev key (audit RS-01). Safe to run
// again: values already under the new key are skipped.
import { closeDb, getDb } from '../lib/rideshare/foundation.ts';
import { currentKeyId, usingEnvironmentKey } from '../lib/rideshare/crypto.ts';
import { reencryptAll } from '../lib/rideshare/store.ts';

if (!usingEnvironmentKey() || !process.env.RIDESHARE_ENCRYPTION_KEY_PREVIOUS) {
  console.error('Set both RIDESHARE_ENCRYPTION_KEY (new) and RIDESHARE_ENCRYPTION_KEY_PREVIOUS (old) first.');
  process.exit(1);
}

const db = await getDb();
try {
  const changed = await reencryptAll(db);
  const left = await reencryptAll(db);
  console.log(
    `Re-encrypted ${changed} values under key ${currentKeyId()} (${db.kind === 'pg' ? 'DATABASE_URL' : 'local PGlite in .data/'}). ${left} left.`,
  );
  if (left > 0) process.exitCode = 1;
} finally {
  await closeDb();
}
