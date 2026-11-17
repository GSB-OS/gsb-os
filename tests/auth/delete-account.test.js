// Deleting an account (SA-04, #44): one student with something in every
// module is deleted, and nothing anywhere still points at them. PGlite in
// memory; Marketplace photos in a memory store.
import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';

import { wrapPglite } from '../../lib/db/db.ts';
import { migrate } from '../../lib/db/migrate.ts';
import { seedUserIds, seedUsersAndGroups } from '../../lib/db/seed.ts';
import { hashPassword } from '../../lib/auth/password.ts';
import { createSession } from '../../lib/auth/session.ts';
import { checkPassword, deleteAccount } from '../../lib/auth/delete-account.ts';
import { PostgresListingStore } from '../../lib/marketplace/store.ts';
import { MemoryPhotoStore } from '../../lib/marketplace/photos.ts';

const NOW = new Date('2026-11-09T20:00:00Z');
const DAY = 86_400_000;
const STRONG = 'quartz-lantern-figure-ochre-71';

let db, ids, marketplace;

beforeEach(async () => {
  db = wrapPglite(new PGlite());
  await migrate(db);
  await seedUsersAndGroups(db, { passwordHash: hashPassword(STRONG) });
  ids = await seedUserIds(db);
  marketplace = { listings: new PostgresListingStore(async () => db), photos: new MemoryPhotoStore() };
});
afterEach(() => db.close());

/** Every table with a user_id, seller_id or created_by column, and how many rows point at `userId`. */
async function rowsPointingAt(userId) {
  const cols = await db.query(
    `select table_name, column_name from information_schema.columns
      where table_schema = 'public' and column_name in ('user_id', 'seller_id', 'created_by', 'uploader_id')`,
  );
  const found = {};
  for (const { table_name: t, column_name: c } of cols) {
    const [{ n }] = await db.query(`select count(*)::int as n from ${t} where ${c} = $1`, [userId]);
    if (n) found[`${t}.${c}`] = n;
  }
  return found;
}

async function giveStudentSomethingEverywhere(userId) {
  // Marketplace: a listing with a photo.
  const photo = await marketplace.photos.put({ contentType: 'image/jpeg', bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xe0]) }, userId, NOW);
  assert.ok(photo.ok, photo.error);
  const listing = await marketplace.listings.create({
    sellerId: userId, title: 'Desk lamp', description: 'Works well.', category: 'furniture', priceCents: 1500, photoUrls: [photo.url],
  });
  await marketplace.photos.attach([photo.url], listing.id, userId);
  // Events: the student holds the only spot; another student waits behind them.
  const [{ id: eventId }] = await db.query(
    `insert into events (title, category, created_by, starts_at, ends_at, capacity)
     values ('Pickup soccer', 'sports', $1, $2, $3, 1) returning id`,
    [ids.leader, new Date(NOW.getTime() + DAY), new Date(NOW.getTime() + DAY + 7_200_000)],
  );
  await db.query("insert into event_signups (event_id, user_id, status, created_at) values ($1, $2, 'going', $3)", [eventId, userId, NOW]);
  await db.query("insert into event_signups (event_id, user_id, status, created_at) values ($1, $2, 'waitlist', $3)", [
    eventId, ids.s2, new Date(NOW.getTime() + 1000),
  ]);
  // Academics: a review and a bidding tip.
  const [{ id: courseId }] = await db.query(
    "insert into academics_courses (code, slug, subject, title) values ('STRAMGT 209', 'stramgt-209', 'STRAMGT', 'Strategy') returning id",
  );
  await db.query(
    "insert into academics_course_reviews (course_id, user_id, rating, body, term_taken) values ($1, $2, 4, 'Clear frameworks and great cases every week.', 'Autumn 2026')",
    [courseId, userId],
  );
  await db.query("insert into academics_bidding_tips (course_id, user_id, body) values ($1, $2, 'Clears in round 1, bid early.')", [courseId, userId]);
  // A signed-in session.
  await createSession(db, userId, { now: NOW });
  return { eventId };
}

describe('deleteAccount', () => {
  test('removes everything the student had, in every module', async () => {
    const { eventId } = await giveStudentSomethingEverywhere(ids.student);
    assert.ok(Object.keys(await rowsPointingAt(ids.student)).length >= 4);

    const result = await deleteAccount(db, ids.student, { now: NOW, marketplace });

    assert.deepEqual(result, { listings: 1, photos: 1, reviews: 1, tips: 1, eventsWithPromotions: 1 });
    assert.deepEqual(await rowsPointingAt(ids.student), {});
    assert.deepEqual(await db.query('select id from users where id = $1', [ids.student]), []);
    assert.deepEqual(await db.query('select * from sessions where user_id = $1', [ids.student]), []);
    // The waitlisted student got the spot.
    assert.deepEqual(await db.query('select user_id, status from event_signups where event_id = $1', [eventId]), [
      { user_id: ids.s2, status: 'going' },
    ]);
  });

  test("keeps other students' data, and events the student organized stay without their name", async () => {
    await giveStudentSomethingEverywhere(ids.s3);
    const before = await rowsPointingAt(ids.s3);
    await deleteAccount(db, ids.leader, { now: NOW, marketplace });
    assert.deepEqual(await rowsPointingAt(ids.s3), before);
    assert.deepEqual(await db.query("select created_by from events where title = 'Pickup soccer'"), [{ created_by: null }]);
  });

  test('returns null for an account that no longer exists', async () => {
    await deleteAccount(db, ids.student, { now: NOW, marketplace });
    assert.equal(await deleteAccount(db, ids.student, { now: NOW, marketplace }), null);
  });
});

describe('checkPassword', () => {
  test('accepts only the right password, and never one for an account without a password', async () => {
    assert.equal(await checkPassword(db, ids.student, STRONG), true);
    assert.equal(await checkPassword(db, ids.student, 'wrong-password-entirely-42'), false);
    await db.query('update users set password_hash = null where id = $1', [ids.s4]);
    assert.equal(await checkPassword(db, ids.s4, ''), false);
    assert.equal(await checkPassword(db, 999_999, STRONG), false);
  });
});
