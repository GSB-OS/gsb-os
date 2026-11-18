// npm run rideshare:reencrypt — re-encrypts stored Rideshare values that
// need it, in two cases:
//
// A. Format upgrade (audit RS-08, issue #85). Values written before the fix
//    ("rs1.") aren't bound to their ride. After deploying the fix, run this
//    once per environment with that environment's RIDESHARE_ENCRYPTION_KEY
//    and DATABASE_URL; it rewrites them as "rs2." values bound to their ride.
//    No previous key is needed. Deploy first: older app code can't read rs2.
//
// B. Key rotation. After rotating RIDESHARE_ENCRYPTION_KEY:
//   1. Set RIDESHARE_ENCRYPTION_KEY_PREVIOUS to the old key and
//      RIDESHARE_ENCRYPTION_KEY to a new one (openssl rand -hex 32), in
//      .env.local for your dev database or in Vercel for preview/production.
//   2. Run this with both set, against that environment's DATABASE_URL.
//   3. Check the key id it prints matches the one the deployed app logs
//      (or run it with the exact values from Vercel), and that it reports 0
//      left. Only then remove RIDESHARE_ENCRYPTION_KEY_PREVIOUS.
//
// Never runs on a laptop's dev key against a shared database, and a previous
// key without a current one is refused, so it can never re-encrypt real data
// under a dev key (audit RS-01). On a local database (PGlite in .data/ or a
// DATABASE_URL on this machine) the dev key is fine. Safe to run again:
// values already up to date are skipped.
import { closeDb, getDb } from '../lib/rideshare/foundation.ts';
import { currentKeyId, isLocalDatabase, usingEnvironmentKey } from '../lib/rideshare/crypto.ts';
import { reencryptAll } from '../lib/rideshare/store.ts';

const rotating = Boolean(process.env.RIDESHARE_ENCRYPTION_KEY_PREVIOUS);
if (rotating && !usingEnvironmentKey()) {
  console.error('RIDESHARE_ENCRYPTION_KEY_PREVIOUS is set but RIDESHARE_ENCRYPTION_KEY is not. Set the new key too.');
  process.exit(1);
}
if (!usingEnvironmentKey() && !isLocalDatabase(process.env.DATABASE_URL)) {
  console.error("Set RIDESHARE_ENCRYPTION_KEY to this database's key first. The local dev key is only for a local database.");
  process.exit(1);
}

const db = await getDb();
try {
  const changed = await reencryptAll(db);
  const left = await reencryptAll(db);
  console.log(
    `${rotating ? 'Key rotation' : 'Format upgrade'}: re-encrypted ${changed} values under key ${currentKeyId()} (${db.kind === 'pg' ? 'DATABASE_URL' : 'local PGlite in .data/'}). ${left} left.`,
  );
  if (left > 0) process.exitCode = 1;
} finally {
  await closeDb();
}
