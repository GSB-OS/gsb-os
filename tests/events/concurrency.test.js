// Several students racing for the last spot: exactly one gets it.
//
// PGlite has a single connection, so there the sign-ups would just run one
// after another and the row lock would never be exercised. This runs against
// your own dev database (DATABASE_URL in .env.local) instead, in a throwaway
// schema that is dropped afterwards, so your tables are never touched.
// Skipped when DATABASE_URL isn't set.
//
// `npm test` runs this file on its own, after every other test file has
// finished (npm run test:db), so it never competes with their database work
// for CPU, and it has its own timeout: creating a schema and running the
// migrations on Neon can take a while, especially when the database is
// waking up from idle.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

import { openPool } from '../../lib/dev-stubs/db.ts';
import { migrate } from '../../lib/dev-stubs/migrate.ts';
import { seedUsersAndGroups } from '../../lib/dev-stubs/seed.ts';
import { seedUserIds } from '../../lib/events/foundation.ts';
import { signUp } from '../../lib/events/mutations.ts';

const url = process.env.DATABASE_URL;

const TIMEOUT_MS = 120_000;

test('racing for the last spot: exactly one is going', { skip: !url && 'DATABASE_URL is not set', timeout: TIMEOUT_MS }, async () => {
  const schema = `events_race_${crypto.randomBytes(4).toString('hex')}`;
  const admin = await openPool(url);
  await admin.exec(`create schema ${schema}`);
  const db = await openPool(url, { searchPath: schema });
  try {
    await migrate(db);
    await seedUsersAndGroups(db);
    const ids = await seedUserIds(db);
    const now = new Date();
    const [{ id }] = await db.query(
      `insert into events (title, category, starts_at, ends_at, capacity)
       values ('Last spot', 'social', $1, $2, 1) returning id`,
      [new Date(now.getTime() + 86_400_000), new Date(now.getTime() + 90_000_000)],
    );
    const students = ['student', 's2', 's3', 's4', 's5'].map((k) => ({ id: ids[k], role: 'student' }));
    const results = await Promise.all(students.map((s) => signUp(db, s, id, { now })));

    assert.equal(results.filter((r) => r.ok && r.status === 'going').length, 1);
    assert.equal(results.filter((r) => r.ok && r.status === 'waitlist').length, 4);
    const [{ going }] = await db.query(
      "select count(*)::int as going from event_signups where event_id = $1 and status = 'going'",
      [id],
    );
    assert.equal(going, 1);
  } finally {
    await db.close();
    await admin.exec(`drop schema ${schema} cascade`);
    await admin.close();
  }
});
