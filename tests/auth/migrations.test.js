// The foundation migration, on an empty database and on a dev database that
// already ran the old stand-in schema (lib/dev-stubs/schema.sql, now removed).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';

import { wrapPglite } from '../../lib/db/db.ts';
import { listMigrations, migrate } from '../../lib/db/migrate.ts';
import { seedUserIds, seedUsersAndGroups } from '../../lib/db/seed.ts';
import { getUserNames } from '../../lib/db/directory.ts';
import { SEED_GROUPS, SEED_USERS } from '../../lib/db/seed-data.ts';
import { seedEvents } from '../../lib/events/seed.ts';
import { listUpcomingEvents } from '../../lib/events/queries.ts';

// The stand-in schema exactly as it was, recorded under its old name.
const OLD_STUB = {
  name: 'lib/dev-stubs/schema.sql',
  sql: `
    create table users (
      id          integer generated always as identity primary key,
      email       text not null unique check (email ~* '@(gsb\\.)?stanford\\.edu$'),
      name        text not null,
      role        text not null default 'student' check (role in ('student', 'group_leader', 'admin')),
      created_at  timestamptz not null default now()
    );
    create table groups (
      id          integer generated always as identity primary key,
      name        text not null,
      slug        text not null unique,
      created_at  timestamptz not null default now()
    );`,
};

const columns = async (db, table) =>
  (
    await db.query(
      'select column_name, data_type from information_schema.columns where table_name = $1 order by ordinal_position',
      [table],
    )
  ).map((c) => `${c.column_name} ${c.data_type}`);

describe('migrations', () => {
  test('foundation runs first, then each module', () => {
    const names = listMigrations().map((m) => m.name);
    assert.equal(names[0], 'db/migrations/foundation/001_users_and_groups.sql');
    assert.ok(names.includes('db/migrations/events/001_create_events.sql'));
  });

  test('users keep integer ids, plus password_hash, the encrypted columns and seeded', async () => {
    const db = wrapPglite(new PGlite());
    await migrate(db);
    assert.deepEqual(await columns(db, 'users'), [
      'id integer', 'email text', 'name text', 'role text', 'created_at timestamp with time zone', 'password_hash text',
      'data_key text', 'email_enc text', 'name_enc text', 'email_hash text', 'seeded boolean',
      'email_verified_at timestamp with time zone',
    ]);
    assert.deepEqual(await columns(db, 'sessions'), [
      'token_hash text', 'user_id integer', 'expires_at timestamp with time zone', 'created_at timestamp with time zone', 'last_seen_at timestamp with time zone',
    ]);
    await db.close();
  });

  test('a dev database from the stand-in schema upgrades in place and keeps its data', async () => {
    const db = wrapPglite(new PGlite());
    const all = listMigrations();
    const events = all.filter((m) => m.name.startsWith('db/migrations/events/'));
    // The old order: stand-in schema, then Events, then seed data.
    await migrate(db, [OLD_STUB, ...events]);
    // Rows as the old stand-in seed wrote them (no password column yet).
    for (const u of SEED_USERS) {
      await db.query('insert into users (email, name, role) values ($1, $2, $3)', [u.email, u.name, u.role]);
    }
    for (const g of SEED_GROUPS) await db.query('insert into groups (name, slug) values ($1, $2)', [g.name, g.slug]);
    // An event and a sign-up as the old app would have stored them.
    const now = new Date('2026-11-09T20:00:00Z');
    const [before] = await db.query("select id from users where email = 'test.student@stanford.edu'");
    const [leader] = await db.query("select id from users where email = 'test.leader@stanford.edu'");
    const [event] = await db.query(
      `insert into events (title, category, created_by, starts_at, ends_at) values ('Pickup soccer', 'sports', $1, $2, $3)
       returning id`,
      [leader.id, new Date(now.getTime() + 86_400_000), new Date(now.getTime() + 90_000_000)],
    );
    await db.query("insert into event_signups (event_id, user_id, status) values ($1, $2, 'going')", [event.id, before.id]);

    // The foundation migration, plus any module migrations newer than that
    // old database (Academics and Marketplace). Events had already run.
    assert.deepEqual(
      await migrate(db, [OLD_STUB, ...all]),
      all.filter((m) => !events.includes(m)).map((m) => m.name),
    );
    assert.equal((await migrate(db, [OLD_STUB, ...all]))[0], undefined, 'nothing left to run');
    assert.ok((await columns(db, 'users')).includes('password_hash text'));
    // Existing rows were encrypted in place: same ids, no plain email or name left.
    assert.equal((await seedUserIds(db)).student, before.id);
    assert.deepEqual(await db.query('select id from users where email is not null or name is not null'), []);
    assert.equal((await getUserNames(db, [before.id])).get(before.id), 'Sam Rivera');
    assert.deepEqual(await db.query('select user_id from event_signups'), [{ user_id: before.id }]);
    assert.equal((await listUpcomingEvents(db, { now })).length, 1);
    // And the new seeds run on it.
    await seedUsersAndGroups(db);
    assert.equal((await db.query('select * from users')).length, SEED_USERS.length);
    await seedEvents(db, { now });
    assert.equal((await listUpcomingEvents(db, { now })).length, 5);
    await db.close();
  });
});
