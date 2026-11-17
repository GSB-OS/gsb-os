// npm run db:seed — runs any pending migrations, then fills the database with
// the test users and groups, the five Events seed events and five sample
// announcements. Safe to run again. The seed events and announcements are
// replaced with fresh ones dated from today.
//
// Test users sign in with the password in SEED_USER_PASSWORD (.env.local).
// Without it they're created with no password and can't sign in.
//
// Refuses to run unless SEED_ALLOWED=1 is set, NODE_ENV isn't production,
// and DATABASE_URL isn't the PRODUCTION_DATABASE_HOST (see seedRefusal in
// lib/db/seed.ts). Seed users are for dev and preview databases only.
import { closeDb, getDb } from '../lib/db/db.ts';
import { migrate } from '../lib/db/migrate.ts';
import { seedRefusal, seedUsersAndGroups } from '../lib/db/seed.ts';
import { MIN_SCORE, rateStrength } from '../lib/auth/strength.ts';
import { seedEvents } from '../lib/events/seed.ts';
import { seedAnnouncements } from '../lib/announcements/seed.ts';

const refusal = seedRefusal();
if (refusal) {
  console.error(refusal);
  process.exit(1);
}

const password = process.env.SEED_USER_PASSWORD;
if (password && rateStrength(password, ['test', 'stanford', 'gsb']).score < MIN_SCORE) {
  console.error('SEED_USER_PASSWORD is too weak (zxcvbn needs 3 out of 4). Use a short phrase of 3 or 4 words.');
  process.exit(1);
}

const db = await getDb();
try {
  await migrate(db);
  const users = await seedUsersAndGroups(db, { password });
  await seedEvents(db);
  await seedAnnouncements(db);
  const [{ n }] = await db.query<{ n: number }>('select count(*)::int as n from events');
  console.log(`Seeded test users, groups and ${n} events (${db.kind === 'pg' ? 'DATABASE_URL' : 'local PGlite in .data/'}).`);
  if (users.skipped.length) {
    console.log(
      `Left ${users.skipped.length} existing ${users.skipped.length === 1 ? 'account' : 'accounts'} alone because the seed didn't create them, so their role and password are unchanged:\n  ${users.skipped.join('\n  ')}`,
    );
  }
  console.log(
    password
      ? 'Test users sign in with SEED_USER_PASSWORD, e.g. test.student@stanford.edu, test.leader@stanford.edu, test.admin@stanford.edu.'
      : 'SEED_USER_PASSWORD is not set, so test users have no password (existing passwords were kept). Add it to .env.local to sign in as them.',
  );
} finally {
  await closeDb();
}
