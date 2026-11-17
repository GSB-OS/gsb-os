// Shared setup for the Events database tests: a fresh, migrated PGlite in
// memory with the seeded users and groups seeded. Never touches .data/ or a
// DATABASE_URL database.
import { after } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

import { wrapPglite } from '../../lib/db/db.ts';
import { migrate } from '../../lib/db/migrate.ts';
import { seedUsersAndGroups } from '../../lib/db/seed.ts';
import { seedGroupIds, seedUserIds } from '../../lib/events/foundation.ts';

export const NOW = new Date('2026-11-09T20:00:00Z'); // Mon, Nov 9 · 12:00 pm Pacific
export const HOUR = 60 * 60 * 1000;

export async function setup() {
  const db = wrapPglite(new PGlite());
  // Close this test's database as soon as the test ends (setup() is called
  // inside a test, so after() runs right after it). Without this, a file keeps
  // every test's PGlite until it exits: about 2.4 GB for the larger files,
  // which got npm test killed for running out of memory on a 16-core machine.
  // Tests that close the database themselves are fine: a second close is ignored.
  after(() => db.close().catch(() => {}));
  await migrate(db);
  await seedUsersAndGroups(db);
  const ids = await seedUserIds(db);
  const groups = await seedGroupIds(db);
  const roles = Object.fromEntries(
    (await db.query('select id, role from users')).map((u) => [u.id, u.role]),
  );
  /** A viewer as currentUser() would return it, by seed key. */
  const as = (key) => ({ id: ids[key], role: roles[ids[key]] });
  return { db, ids, groups, as };
}

/** Inserts an event directly; starts tomorrow by default, organized by the leader. */
export async function makeEvent(ctx, o = {}) {
  const startsAt = o.startsAt ?? new Date(NOW.getTime() + 24 * HOUR);
  const [{ id }] = await ctx.db.query(
    `insert into events (title, category, created_by, starts_at, ends_at, capacity, status, group_id)
     values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
    [
      o.title ?? 'Test event', o.category ?? 'social',
      o.createdBy === undefined ? ctx.ids.leader : o.createdBy,
      startsAt, new Date(startsAt.getTime() + 2 * HOUR),
      o.capacity === undefined ? 2 : o.capacity, o.status ?? 'scheduled', o.groupId ?? null,
    ],
  );
  return id;
}

/** Sign-ups of an event as [userId, status], in sign-up order. */
export async function signupsOf(db, eventId) {
  const rows = await db.query(
    'select user_id, status from event_signups where event_id = $1 order by created_at, id',
    [eventId],
  );
  return rows.map((r) => [r.user_id, r.status]);
}

/** A valid event form, as strings from FormData. Starts Thu, Nov 12, 6 pm Pacific. */
export const form = (o = {}) => ({
  title: 'Case practice',
  description: '',
  category: 'career',
  location: 'Knight Management Center, room 210',
  startsAt: '2026-11-12T18:00',
  endsAt: '2026-11-12T19:00',
  capacity: '12',
  groupId: '',
  ...o,
});
