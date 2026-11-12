// The dev-only "Pick a test user" stand-in must never work in production.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';

import { wrapPglite } from '../../lib/dev-stubs/db.ts';
import { migrate } from '../../lib/dev-stubs/migrate.ts';
import { seedUsersAndGroups } from '../../lib/dev-stubs/seed.ts';
import { findTestUser, testUserSwitcherEnabled } from '../../lib/dev-stubs/current-user.ts';
import { SWITCHER_USERS } from '../../lib/dev-stubs/seed-data.ts';

const dev = { NODE_ENV: 'development' };
const prod = { NODE_ENV: 'production' };

describe('test user switcher', () => {
  let db;
  before(async () => {
    db = wrapPglite(new PGlite());
    await migrate(db);
    await seedUsersAndGroups(db);
  });
  after(() => db.close());

  test('offers exactly one student, one group leader and one admin', () => {
    assert.deepEqual(SWITCHER_USERS.map((u) => u.role), ['student', 'group_leader', 'admin']);
  });

  test('is off in production', () => {
    assert.equal(testUserSwitcherEnabled(prod), false);
    assert.equal(testUserSwitcherEnabled(dev), true);
  });

  test('production: nobody is signed in, whatever the cookie says', async () => {
    for (const u of SWITCHER_USERS) assert.equal(await findTestUser(db, u.email, prod), null);
    assert.equal(await findTestUser(db, undefined, prod), null);
  });

  test('development: the picked user, with their role', async () => {
    for (const u of SWITCHER_USERS) {
      const user = await findTestUser(db, u.email, dev);
      assert.equal(user?.email, u.email);
      assert.equal(user?.role, u.role);
    }
  });

  test('development: no cookie, or one naming anyone else, means the test student', async () => {
    for (const email of [undefined, '', 'test.student2@stanford.edu', 'someone@example.com']) {
      assert.equal((await findTestUser(db, email, dev))?.role, 'student');
    }
  });

  test('every seeded address is a Stanford one', async () => {
    const rows = await db.query('select email from users');
    for (const { email } of rows) assert.match(email, /@(gsb\.)?stanford\.edu$/);
  });
});
