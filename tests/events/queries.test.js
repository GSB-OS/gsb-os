// Events queries, migration and seed against a real Postgres (PGlite, in
// memory). Never touches .data/ or a DATABASE_URL database.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';

import { wrapPglite } from '../../lib/db/db.ts';
import { migrate } from '../../lib/db/migrate.ts';
import { seedUserIds, seedUsersAndGroups } from '../../lib/db/seed.ts';
import { seedEvents, SEED_EVENTS, SAMPLE_DESCRIPTION_NOTE } from '../../lib/events/seed.ts';
import { listUpcomingEvents } from '../../lib/events/queries.ts';
import { formatEventWhen } from '../../lib/events/format.js';

const now = new Date('2026-11-09T20:00:00Z'); // Mon, Nov 9 · 12:00 pm Pacific
const DAY = 24 * 60 * 60 * 1000;

/** A fresh, migrated database. */
async function freshDb() {
  const db = wrapPglite(new PGlite());
  await migrate(db);
  return db;
}

describe('migrations', () => {
  test('apply once, then are a no-op', async () => {
    const db = await freshDb();
    assert.deepEqual(await migrate(db), []);
    const tables = await db.query(
      // Other modules' tables (academics_...) are left out: this checks the Events and foundation ones.
      "select table_name from information_schema.tables where table_schema = 'public' and table_name not like 'academics\\_%' order by 1",
    );
    // These tables, among any other modules' tables (Rideshare, ...).
    // listing_photos and listings come from db/migrations/marketplace/;
    // announcements and group_follows from db/migrations/announcements/.
    // auth_limits and group_leaders come from db/migrations/foundation/.
    const expected = ['announcements', 'auth_limits', 'event_signups', 'events', 'group_follows', 'group_leaders', 'groups', 'listing_photos', 'listings', 'schema_migrations', 'sessions', 'users'];
    assert.deepEqual(
      tables.map((t) => t.table_name).filter((name) => expected.includes(name)),
      expected,
    );
    await db.close();
  });

  test('the database enforces the plan: category, end after start, capacity, one sign-up each', async () => {
    const db = await freshDb();
    await seedUsersAndGroups(db);
    const insert = (o) =>
      db.query(
        `insert into events (title, category, starts_at, ends_at, capacity)
         values ($1, $2, $3, $4, $5) returning id`,
        [o.title ?? 'Test', o.category ?? 'social', o.startsAt ?? now, o.endsAt ?? new Date(now.getTime() + DAY), o.capacity ?? null],
      );
    await assert.rejects(insert({ category: 'party' }));
    await assert.rejects(insert({ endsAt: now }));
    await assert.rejects(insert({ capacity: 0 }));
    const [{ id }] = await insert({});
    const [{ id: userId }] = await db.query('select id from users limit 1');
    await db.query("insert into event_signups (event_id, user_id, status) values ($1, $2, 'going')", [id, userId]);
    await assert.rejects(
      db.query("insert into event_signups (event_id, user_id, status) values ($1, $2, 'waitlist')", [id, userId]),
    );
    await db.close();
  });

  test('deleting an account deletes its sign-ups and keeps the events it organized', async () => {
    const db = await freshDb();
    await seedUsersAndGroups(db);
    await seedEvents(db, { now });
    const [leader] = await db.query("select id from users where role = 'group_leader'");
    const student = { id: (await seedUserIds(db)).student };
    await db.query('delete from users where id = any($1)', [[leader.id, student.id]]);
    const [{ n }] = await db.query('select count(*)::int as n from event_signups where user_id = $1', [student.id]);
    assert.equal(n, 0);
    const events = await db.query('select created_by from events where title = $1', ['Sample: Pickup soccer']);
    assert.deepEqual(events, [{ created_by: null }]);
    await db.close();
  });
});

describe('listUpcomingEvents', () => {
  let db;
  before(async () => {
    db = await freshDb();
    await seedUsersAndGroups(db);
    await seedEvents(db, { now });
  });
  after(() => db.close());

  test('empty database: no events', async () => {
    const empty = await freshDb();
    assert.deepEqual(await listUpcomingEvents(empty, { now }), []);
    await empty.close();
  });

  test('lists the five seed events, soonest first', async () => {
    const events = await listUpcomingEvents(db, { now });
    assert.deepEqual(
      events.map((e) => e.title),
      SEED_EVENTS.map((e) => `Sample: ${e.title}`),
    );
    for (let i = 1; i < events.length; i++) assert.ok(events[i - 1].startsAt <= events[i].startsAt);
  });

  test('seed dates are relative to the day it runs, in Pacific time', async () => {
    const events = await listUpcomingEvents(db, { now });
    assert.deepEqual(
      events.map((e) => formatEventWhen(e.startsAt, e.endsAt)),
      [
        'Tue, Nov 10 · 6:00–8:00 pm',
        'Wed, Nov 11 · 4:00–5:30 pm',
        'Fri, Nov 13 · 5:00–7:00 pm',
        'Sat, Nov 14 · 12:00–1:00 pm',
        'Sun, Nov 15 · 10:00 am–5:00 pm',
      ],
    );
  });

  test('counts going and waitlist; capacity and status come through', async () => {
    const byTitle = Object.fromEntries((await listUpcomingEvents(db, { now })).map((e) => [e.title.replace(/^Sample: /, ''), e]));
    assert.deepEqual(pick(byTitle['Finance core review session']), { going: 3, waitlist: 0, capacity: 40, status: 'scheduled' });
    assert.deepEqual(pick(byTitle['Pickup soccer']), { going: 2, waitlist: 2, capacity: 2, status: 'scheduled' });
    assert.deepEqual(pick(byTitle['Patio social']), { going: 5, waitlist: 0, capacity: null, status: 'scheduled' });
    assert.deepEqual(pick(byTitle['Consulting case practice']), { going: 1, waitlist: 0, capacity: 12, status: 'scheduled' });
    assert.deepEqual(pick(byTitle['Wine country day trip']), { going: 2, waitlist: 0, capacity: 30, status: 'cancelled' });
  });

  test('every seed event is labeled as sample data, in its title and description', async () => {
    const rows = await db.query("select title, description from events where source = 'gsb_os'");
    assert.equal(rows.length, SEED_EVENTS.length);
    for (const r of rows) {
      assert.match(r.title, /^Sample: /);
      assert.ok(r.description.startsWith(SAMPLE_DESCRIPTION_NOTE), r.description);
    }
  });

  test('returns counts only, never who signed up', async () => {
    const [event] = await listUpcomingEvents(db, { now });
    assert.deepEqual(Object.keys(event).sort(), [
      'capacity', 'category', 'description', 'endsAt', 'externalUrl', 'going', 'host', 'id', 'location', 'signupDeadline', 'source', 'startsAt', 'status',
      'title', 'waitlist',
    ]);
  });

  test('events that have ended drop off; one in progress stays', async () => {
    const later = new Date(now.getTime() + 2 * DAY + 60 * 60 * 1000); // during Pickup soccer
    const titles = (await listUpcomingEvents(db, { now: later })).map((e) => e.title.replace(/^Sample: /, ''));
    assert.deepEqual(titles, ['Pickup soccer', 'Patio social', 'Consulting case practice', 'Wine country day trip']);
  });

  test('seeding again replaces the events instead of adding more', async () => {
    await seedEvents(db, { now });
    assert.equal((await listUpcomingEvents(db, { now })).length, 5);
  });
});

/** @param {any} e */
const pick = (e) => ({ going: e.going, waitlist: e.waitlist, capacity: e.capacity, status: e.status });
