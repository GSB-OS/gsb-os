// The sample sellers: made-up accounts that own the sample listings on
// production and previews, where the seed users don't exist
// (scripts/marketplace-samples.ts runs this on every Vercel build).
//
// Nobody can sign in to them: their emails end in .invalid, a domain that
// can never exist, so Google sign-in (Stanford accounts only) never matches
// one, and they have no password. They're marked as seeded.
// They use the seed users' made-up names, so the samples read the same as on
// a dev database.

import type { Db } from './foundation.ts';
import { emailHashes, firstByHash, insertUser } from './foundation.ts';
import { SEED_USERS } from '../db/seed-data.ts';
import type { SellerKey } from './seed.ts';

export const SAMPLE_SELLER_DOMAIN = 'samples.gsb-os.invalid';

/** The sample seller standing in for each seed user, by the same key. */
export const SAMPLE_SELLERS: readonly { key: SellerKey; email: string; name: string }[] = SEED_USERS.map((u) => ({
  key: u.key,
  email: `sample.${u.key}@${SAMPLE_SELLER_DOMAIN}`,
  name: u.name,
}));

/** Ids of the sample sellers, by key. Creates the ones that don't exist yet. */
export async function ensureSampleSellers(db: Db): Promise<Record<SellerKey, number>> {
  const ids = {} as Record<SellerKey, number>;
  for (const s of SAMPLE_SELLERS) {
    const hashes = emailHashes(s.email);
    const rows = await db.query<{ id: number; email_hash: string }>('select id, email_hash from users where email_hash = any($1)', [hashes]);
    const row = firstByHash(rows, hashes);
    ids[s.key] = row
      ? row.id
      : (await insertUser(db, { email: s.email, name: s.name, role: 'student', passwordHash: null, seeded: true })).id;
  }
  return ids;
}
