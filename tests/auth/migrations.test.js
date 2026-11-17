// The foundation migration, on an empty database and on a dev database that
// already ran the old stand-in schema (lib/dev-stubs/schema.sql, now removed).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';

import { wrapPglite } from '../../lib/db/db.ts';
import { listMigrations, migrate } from '../../lib/db/migrate.ts';
import { seedUsersAndGroups } from '../../lib/db/seed.ts';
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

  test('users keep integer ids and the columns Events uses, plus password_hash', async () => {
    const db = wrapPglite(new PGlite());
    await migrate(db);
    assert.deepEqual(await columns(db, 'users'), [
      'id integer', 'email text', 'name text', 'role text', 'created_at timestamp with time zone', 'password_hash text',
    ]);
    assert.deepEqual(await columns(db, 'sessions'), [
      'token_hash text', 'user_id integer', 'expires_at timestamp with time zone', 'created_at timestamp with time zone',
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
    const now = new Date('2026-11-09T20:00:00Z');
    await seedEvents(db, { now });
    const [before] = await db.query("select id from users where email = 'test.student@stanford.edu'");

    // The foundation migration, plus any module migrations newer than that
    // old database (Academics, Announcements and Marketplace). Events had already run.
    assert.deepEqual(
      await migrate(db, [OLD_STUB, ...all]),
      all.filter((m) => !events.includes(m)).map((m) => m.name),
    );
    assert.equal((await migrate(db, [OLD_STUB, ...all]))[0], undefined, 'nothing left to run');
    assert.ok((await columns(db, 'users')).includes('password_hash text'));
    const [after] = await db.query("select id from users where email = 'test.student@stanford.edu'");
    assert.equal(after.id, before.id);
    assert.equal((await listUpcomingEvents(db, { now })).length, 5);
    // And the new seed runs on it.
    await seedUsersAndGroups(db);
    assert.equal((await db.query('select * from users')).length, SEED_USERS.length);
    await db.close();
  });
});
