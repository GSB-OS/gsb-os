// Several students racing for the last seat: exactly one gets it.
//
// Same approach as tests/events/concurrency.test.js: PGlite has a single
// connection, so the row lock would never be exercised there. This runs
// against your own dev database (DATABASE_URL in .env.local), in a throwaway
// schema that is dropped afterwards. Skipped when DATABASE_URL isn't set.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

import { openPool } from '../../lib/db/db.ts';
import { migrate } from '../../lib/db/migrate.ts';
import { seedUsersAndGroups } from '../../lib/db/seed.ts';
import { seedUserIds } from '../../lib/rideshare/foundation.ts';
import { setMasterKeysForTests } from '../../lib/rideshare/crypto.ts';
import { createRide, joinRide } from '../../lib/rideshare/store.ts';

const url = process.env.DATABASE_URL;

test('racing for the last seat: exactly one is in', { skip: !url && 'DATABASE_URL is not set', timeout: 120_000 }, async () => {
  setMasterKeysForTests(crypto.randomBytes(32).toString('hex'));
  const schema = `rideshare_race_${crypto.randomBytes(4).toString('hex')}`;
  const admin = await openPool(url);
  await admin.exec(`create schema ${schema}`);
  const db = await openPool(url, { searchPath: schema });
  try {
    await migrate(db);
    await seedUsersAndGroups(db);
    const ids = await seedUserIds(db);
    const now = new Date();
    const departAt = new Date(now.getTime() + 2 * 86_400_000);
    const created = await createRide(
      db,
      { id: ids.leader, role: 'group_leader' },
      { destination: 'SFO', originArea: 'GSB campus', departAt, maxPeople: '2', airport: 'SFO', direction: 'to_airport' },
      { now, postAnyway: true },
    );
    assert.equal(created.ok, true);
    const students = ['student', 's2', 's3', 's4', 's5'].map((k) => ({ id: ids[k], role: 'student' }));
    const results = await Promise.all(students.map((s) => joinRide(db, s, created.id, { now })));

    assert.equal(results.filter((r) => r.ok).length, 1);
    assert.equal(results.filter((r) => !r.ok && r.reason === 'full').length, 4);
    const [{ n }] = await db.query('select count(*)::int as n from trip_members where trip_id = $1', [created.id]);
    assert.equal(n, 2);
  } finally {
    await db.close();
    await admin.exec(`drop schema ${schema} cascade`);
    await admin.close();
  }
});

test('one student joining many rides at once still stops at the daily limit (audit RS-03)', { skip: !url && 'DATABASE_URL is not set', timeout: 120_000 }, async () => {
  const { RIDE_LIMITS } = await import('../../lib/rideshare/limits.js');
  setMasterKeysForTests(crypto.randomBytes(32).toString('hex'));
  const schema = `rideshare_limit_${crypto.randomBytes(4).toString('hex')}`;
  const admin = await openPool(url);
  await admin.exec(`create schema ${schema}`);
  const db = await openPool(url, { searchPath: schema });
  try {
    await migrate(db);
    await seedUsersAndGroups(db);
    const ids = await seedUserIds(db);
    const organizers = ['leader', 'admin', 's2', 's3', 's4', 's5'];
    const now = new Date();
    const rides = [];
    // Posted "over the past days" so the organizers' own posting limits don't get in the way.
    for (let i = 0; i < RIDE_LIMITS.joinsPerDay + 5; i++) {
      const key = organizers[i % organizers.length];
      const postedAt = new Date(now.getTime() - (Math.floor(i / organizers.length) + 1) * 25 * 3_600_000);
      const r = await createRide(
        db,
        { id: ids[key], role: 'student' },
        { destination: 'Tahoe', originArea: 'GSB campus', departAt: new Date(now.getTime() + (i + 2) * 86_400_000), maxPeople: '4' },
        { now: postedAt, postAnyway: true },
      );
      assert.equal(r.ok, true, JSON.stringify(r));
      rides.push(r.id);
    }
    const me = { id: ids.student, role: 'student' };
    const results = await Promise.all(rides.map((id) => joinRide(db, me, id, { now })));
    assert.equal(results.filter((r) => r.ok).length, RIDE_LIMITS.joinsPerDay);
    assert.equal(results.filter((r) => !r.ok && 'limit' in r).length, 5);
  } finally {
    await db.close();
    await admin.exec(`drop schema ${schema} cascade`);
    await admin.close();
  }
});
