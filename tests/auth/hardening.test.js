// The security fixes for issues #43 (attempt limits), #45 (seed safety),
// #49 (one account per Stanford address) and #51 (idle sessions and signing
// out everywhere). PGlite in memory and a fake Pwned Passwords API: never
// touches .data/, a DATABASE_URL database or the network.
import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

import { wrapPglite } from '../../lib/db/db.ts';
import { listMigrations, migrate } from '../../lib/db/migrate.ts';
import { seedRefusal, seedUsersAndGroups, seedUserIds } from '../../lib/db/seed.ts';
import { SEED_USERS } from '../../lib/db/seed-data.ts';
import { seedEvents } from '../../lib/events/seed.ts';
import { insertUser } from '../../lib/db/users.ts';
import { getContactEmails, getUserNames } from '../../lib/db/directory.ts';
import { signUp, signIn, MESSAGES } from '../../lib/auth/accounts.ts';
import { signUpVerified } from './verify-helpers.js';
import { hashPassword } from '../../lib/auth/password.ts';
import { LIMITS, clientIp, hitLimit, limitKey, tooManyAttempts } from '../../lib/auth/rate-limit.ts';
import {
  IDLE_TIMEOUT_MS,
  TOUCH_INTERVAL_MS,
  createSession,
  findSessionUser,
  hashToken,
  revokeUserSessions,
  setPasswordHash,
  setUserRole,
} from '../../lib/auth/session.ts';

const STRONG = 'quartz-lantern-figure-ochre-71';
const OTHER = 'velvet-harbor-compass-thistle-38';
const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const NOW = new Date('2026-11-17T20:00:00Z');
const at = (ms) => new Date(NOW.getTime() + ms);
const sha1 = (s) => crypto.createHash('sha1').update(s, 'utf8').digest('hex').toUpperCase();
const sha256 = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');

/** A fake Pwned Passwords API that counts its calls. */
function fakePwned({ leaked = {} } = {}) {
  const calls = [];
  const fetch = async (url) => {
    calls.push(url);
    const prefix = String(url).slice(-5);
    const lines = Object.entries(leaked)
      .filter(([pw]) => sha1(pw).startsWith(prefix))
      .map(([pw, n]) => `${sha1(pw).slice(5)}:${n}`);
    return new Response(lines.join('\r\n'));
  };
  fetch.calls = calls;
  return fetch;
}

const good = { name: 'Sam Rivera', email: 'sam.rivera@stanford.edu', password: STRONG };
const IP = '203.0.113.7';

let db;
beforeEach(async () => {
  db = wrapPglite(new PGlite());
  await migrate(db);
});
afterEach(() => db.close());

describe('#43 attempt limits', () => {
  describe('sign-in', () => {
    beforeEach(async () => {
      await signUpVerified(db, good, { fetch: fakePwned(), now: NOW });
      await db.query('delete from auth_limits');
    });

    test('10 attempts per IP per 15 minutes, then even the right password waits', async () => {
      for (let i = 0; i < 10; i++) {
        const r = await signIn(db, { email: `nobody${i}@stanford.edu`, password: 'x' }, { ip: IP, now: at(i * MIN) });
        assert.deepEqual(r, { ok: false, formError: MESSAGES.signInFailed });
      }
      const r = await signIn(db, { email: good.email, password: STRONG }, { ip: IP, now: at(10 * MIN) });
      assert.deepEqual(r, { ok: false, formError: 'Too many attempts. Try again in 5 minutes.' });
      // Another IP isn't affected.
      assert.equal((await signIn(db, { email: good.email, password: STRONG }, { ip: '198.51.100.2', now: at(10 * MIN) })).ok, true);
      // And once the window has passed, this IP can sign in again.
      assert.equal((await signIn(db, { email: good.email, password: STRONG }, { ip: IP, now: at(15 * MIN) })).ok, true);
    });

    test('5 attempts per email per 15 minutes, from any number of IPs', async () => {
      for (let i = 0; i < 5; i++) {
        const r = await signIn(db, { email: good.email, password: `wrong-${i}` }, { ip: `198.51.100.${i}`, now: NOW });
        assert.equal(r.formError, MESSAGES.signInFailed);
      }
      const r = await signIn(db, { email: good.email, password: STRONG }, { ip: '198.51.100.99', now: at(MIN) });
      assert.deepEqual(r, { ok: false, formError: 'Too many attempts. Try again in 14 minutes.' });
      // The GSB form of the address shares the same count.
      const gsb = await signIn(db, { email: 'Sam.Rivera@gsb.stanford.edu', password: STRONG }, { now: at(MIN) });
      assert.equal(gsb.ok, false);
      assert.equal((await signIn(db, { email: good.email, password: STRONG }, { now: at(15 * MIN) })).ok, true);
    });

    test('a successful sign-in clears the email count', async () => {
      for (let i = 0; i < 4; i++) await signIn(db, { email: good.email, password: 'wrong' }, { now: NOW });
      assert.equal((await signIn(db, { email: good.email, password: STRONG }, { now: NOW })).ok, true);
      for (let i = 0; i < 4; i++) await signIn(db, { email: good.email, password: 'wrong' }, { now: NOW });
      assert.equal((await signIn(db, { email: good.email, password: STRONG }, { now: NOW })).ok, true);
    });

    test('limits apply whether or not the email has an account', async () => {
      for (let i = 0; i < 5; i++) await signIn(db, { email: 'nobody@stanford.edu', password: 'x' }, { now: NOW });
      const r = await signIn(db, { email: 'nobody@stanford.edu', password: 'x' }, { now: NOW });
      assert.match(r.formError, /^Too many attempts/);
    });
  });

  describe('sign-up', () => {
    test('5 attempts per IP per hour, and the Pwned Passwords API is only called within them', async () => {
      const fetch = fakePwned();
      for (let i = 0; i < 5; i++) {
        const r = await signUp(db, { ...good, email: `student${i}@stanford.edu` }, { fetch, ip: IP, now: at(i * MIN) });
        assert.equal(r.ok, true, `attempt ${i + 1}`);
      }
      const r = await signUp(db, { ...good, email: 'student9@stanford.edu' }, { fetch, ip: IP, now: at(5 * MIN) });
      assert.deepEqual(r, { ok: false, fieldErrors: {}, formError: 'Too many attempts. Try again in 55 minutes.' });
      assert.equal(fetch.calls.length, 5);
      assert.equal((await signUp(db, { ...good, email: 'student9@stanford.edu' }, { fetch, ip: IP, now: at(HOUR) })).ok, true);
    });

    test('5 attempts per email per hour, from any number of IPs', async () => {
      const fetch = fakePwned({ leaked: { [STRONG]: 3 } });
      for (let i = 0; i < 5; i++) {
        const r = await signUp(db, good, { fetch, ip: `198.51.100.${i}`, now: NOW });
        assert.deepEqual(r.fieldErrors, { password: MESSAGES.passwordPwned });
      }
      const r = await signUp(db, { ...good, email: 'Sam.Rivera@GSB.stanford.edu', password: OTHER }, { fetch, ip: '198.51.100.9', now: NOW });
      assert.deepEqual(r, { ok: false, fieldErrors: {}, formError: 'Too many attempts. Try again in 1 hour.' });
      assert.equal(fetch.calls.length, 5);
    });

    test("form mistakes don't count, so a typo doesn't lock anyone out", async () => {
      for (let i = 0; i < 10; i++) {
        await signUp(db, { ...good, email: 'sam@gmail.com' }, { fetch: fakePwned(), ip: IP, now: NOW });
        await signUp(db, { ...good, name: '' }, { fetch: fakePwned(), ip: IP, now: NOW });
      }
      assert.equal((await signUp(db, good, { fetch: fakePwned(), ip: IP, now: NOW })).ok, true);
    });
  });

  test('the table holds only hashes, never the IP address or email', async () => {
    await signUp(db, good, { fetch: fakePwned(), ip: IP, now: NOW });
    await signIn(db, { email: good.email, password: 'wrong' }, { ip: IP, now: NOW });
    const rows = await db.query('select * from auth_limits order by action');
    assert.deepEqual(rows.map((r) => r.action), ['sign_in_email', 'sign_in_ip', 'sign_up_email', 'sign_up_ip']);
    const dump = JSON.stringify(rows);
    for (const raw of [IP, good.email, 'sam.rivera']) assert.ok(!dump.includes(raw), raw);
    assert.ok(rows.some((r) => r.key_hash === limitKey(IP)));
    assert.deepEqual(Object.keys(rows[0]).sort(), ['action', 'count', 'key_hash', 'window_start']);
    // The hashes are keyed, so a plain SHA-256 of the IP or email doesn't
    // match them, and the email's key differs from its users.email_hash.
    for (const raw of [IP, good.email]) assert.ok(!rows.some((r) => r.key_hash === sha256(raw)), raw);
    const [user] = await db.query('select email_hash from users');
    assert.ok(!rows.some((r) => r.key_hash === user.email_hash));
  });

  test('two attempts at the same moment both count', async () => {
    const limit = { action: 'sign_in_ip', max: 3, windowMs: 15 * MIN };
    const results = await Promise.all(Array.from({ length: 6 }, () => hitLimit(db, limit, IP, { now: NOW })));
    assert.equal(results.filter((r) => r === null).length, 3);
  });

  test('old rows are deleted on later attempts', async () => {
    await hitLimit(db, LIMITS.signUpIp, IP, { now: NOW });
    await hitLimit(db, LIMITS.signInIp, '198.51.100.1', { now: at(2 * HOUR) });
    assert.deepEqual((await db.query('select action from auth_limits')).map((r) => r.action), ['sign_in_ip']);
  });

  test('the client IP is the first x-forwarded-for entry', () => {
    assert.equal(clientIp('203.0.113.7'), '203.0.113.7');
    assert.equal(clientIp(' 203.0.113.7 , 10.0.0.1, 10.0.0.2'), '203.0.113.7');
    assert.equal(clientIp('2001:DB8::1, 10.0.0.1'), '2001:db8::1');
    for (const v of [null, undefined, '', 'unknown', 'not-an-ip, 203.0.113.7', ',203.0.113.7']) {
      assert.equal(clientIp(v), null, String(v));
    }
  });

  test('the message says when to try again, in plain words', () => {
    assert.equal(tooManyAttempts(at(30 * 1000), NOW), 'Too many attempts. Try again in 1 minute.');
    assert.equal(tooManyAttempts(at(MIN), NOW), 'Too many attempts. Try again in 1 minute.');
    assert.equal(tooManyAttempts(at(14 * MIN + 1), NOW), 'Too many attempts. Try again in 15 minutes.');
    assert.equal(tooManyAttempts(at(HOUR), NOW), 'Too many attempts. Try again in 1 hour.');
    assert.equal(tooManyAttempts(at(3 * HOUR), NOW), 'Too many attempts. Try again in 3 hours.');
  });
});

describe('#45 seed safety', () => {
  test('refuses without SEED_ALLOWED=1, in production, or against the production host', () => {
    const dev = 'postgresql://user@ep-dev-123.us-east-2.aws.neon.tech/neondb';
    const prod = 'postgresql://user@ep-prod-456-pooler.us-east-2.aws.neon.tech/neondb';
    const prodHost = 'ep-prod-456.us-east-2.aws.neon.tech';
    assert.equal(seedRefusal({ SEED_ALLOWED: '1' }), null);
    assert.equal(seedRefusal({ SEED_ALLOWED: '1', DATABASE_URL: dev, PRODUCTION_DATABASE_HOST: prodHost }), null);
    for (const env of [
      {},
      { DATABASE_URL: dev },
      { SEED_ALLOWED: 'true', DATABASE_URL: dev },
      { SEED_ALLOWED: '1', NODE_ENV: 'production' },
      { SEED_ALLOWED: '1', VERCEL_ENV: 'production' },
      { SEED_ALLOWED: '1', DATABASE_URL: prod, PRODUCTION_DATABASE_HOST: prodHost },
      { SEED_ALLOWED: '1', DATABASE_URL: prod, PRODUCTION_DATABASE_HOST: `other.example.com, ${prodHost.toUpperCase()}` },
      { SEED_ALLOWED: '1', DATABASE_URL: 'not a url', PRODUCTION_DATABASE_HOST: prodHost },
    ]) {
      assert.equal(typeof seedRefusal(env), 'string', JSON.stringify(env));
    }
  });

  test("an account someone signed up for with a test address is never changed", async () => {
    const pre = await signUpVerified(db, { name: 'Not An Admin', email: 'test.admin@gsb.stanford.edu', password: OTHER }, { fetch: fakePwned() });
    assert.equal(pre.ok, true);
    const { token } = await createSession(db, pre.user.id, { now: NOW });
    const result = await seedUsersAndGroups(db, { password: STRONG });
    assert.deepEqual(result.skipped, ['test.admin@stanford.edu']);
    assert.equal((await db.query('select count(*)::int as n from users'))[0].n, SEED_USERS.length);
    const [row] = await db.query('select role, seeded from users where id = $1', [pre.user.id]);
    assert.deepEqual(row, { role: 'student', seeded: false });
    assert.equal((await getUserNames(db, [pre.user.id])).get(pre.user.id), 'Not An Admin');
    // Their own password still works, the seed password doesn't, and they stay signed in.
    assert.equal((await signIn(db, { email: 'test.admin@stanford.edu', password: OTHER })).ok, true);
    assert.equal((await signIn(db, { email: 'test.admin@stanford.edu', password: STRONG })).ok, false);
    assert.equal((await findSessionUser(db, token, { now: NOW }))?.role, 'student');
    // Seeding again without a password changes nothing either.
    await seedUsersAndGroups(db);
    assert.equal((await db.query('select role from users where id = $1', [pre.user.id]))[0].role, 'student');
  });

  test('an older account hashed from the @gsb.stanford.edu form of a test address is left alone too', async () => {
    // Stored the way sign-up did before canonicalEmail: hashed from the address as typed.
    const old = await insertUser(db, {
      email: 'test.leader@gsb.stanford.edu',
      name: 'Not A Leader',
      role: 'student',
      passwordHash: await hashPassword(OTHER),
      emailVerified: true,
    });
    const result = await seedUsersAndGroups(db, { password: STRONG });
    assert.deepEqual(result.skipped, ['test.leader@stanford.edu']);
    assert.equal((await db.query('select count(*)::int as n from users'))[0].n, SEED_USERS.length);
    assert.equal((await signIn(db, { email: 'test.leader@stanford.edu', password: STRONG })).ok, false);
    assert.equal((await signIn(db, { email: 'test.leader@stanford.edu', password: OTHER })).user?.id, old.id);
    assert.equal((await db.query('select role from users where id = $1', [old.id]))[0].role, 'student');
    // And the seed doesn't make them lead the seed leader's groups.
    assert.deepEqual(await db.query('select group_id from group_leaders where user_id = $1', [old.id]), []);
  });

  test('users the seed created are marked and kept up to date', async () => {
    const first = await seedUsersAndGroups(db);
    assert.equal(first.created.length, SEED_USERS.length);
    assert.equal((await db.query('select count(*)::int as n from users where seeded')).at(0).n, SEED_USERS.length);
    const again = await seedUsersAndGroups(db, { password: STRONG });
    assert.equal(again.updated.length, SEED_USERS.length);
    assert.equal((await signIn(db, { email: 'test.admin@stanford.edu', password: STRONG })).user?.role, 'admin');
  });

  test('reseeding with the same password keeps test users signed in, and a new password signs them out', async () => {
    await seedUsersAndGroups(db, { password: STRONG });
    const ids = await seedUserIds(db);
    const { token } = await createSession(db, ids.student, { now: NOW });
    await seedUsersAndGroups(db, { password: STRONG });
    assert.equal((await findSessionUser(db, token, { now: NOW }))?.id, ids.student);
    await seedUsersAndGroups(db, { password: OTHER });
    assert.equal(await findSessionUser(db, token, { now: NOW }), null);
    assert.equal((await signIn(db, { email: 'test.student@stanford.edu', password: OTHER })).ok, true);
  });

  test("the seed's role reset signs out a seeded user whose role it lowers", async () => {
    await seedUsersAndGroups(db);
    const ids = await seedUserIds(db);
    await db.query("update users set role = 'admin' where id = $1", [ids.student]);
    const { token } = await createSession(db, ids.student, { now: NOW });
    await seedUsersAndGroups(db);
    assert.equal((await db.query('select role from users where id = $1', [ids.student]))[0].role, 'student');
    assert.equal(await findSessionUser(db, token, { now: NOW }), null);
  });

  test('seedEvents replaces only events the seed users organized', async () => {
    await seedUsersAndGroups(db);
    const real = await signUpVerified(db, good, { fetch: fakePwned() });
    const [{ id: realEvent }] = await db.query(
      `insert into events (title, category, created_by, starts_at, ends_at) values ('Real event', 'social', $1, $2, $3) returning id`,
      [real.user.id, at(DAY), at(DAY + HOUR)],
    );
    await db.query("insert into event_signups (event_id, user_id, status) values ($1, $2, 'going')", [realEvent, real.user.id]);
    await seedEvents(db, { now: NOW });
    await seedEvents(db, { now: NOW });
    const titles = (await db.query("select title from events where source = 'gsb_os' order by title")).map((r) => r.title);
    assert.equal(titles.length, 6);
    assert.ok(titles.includes('Real event'));
    assert.equal((await db.query('select * from event_signups where event_id = $1', [realEvent])).length, 1);
  });
});

describe('#49 one account per Stanford address', () => {
  test('a + tag is refused with a message saying how to fix it', async () => {
    const fetch = fakePwned();
    const r = await signUp(db, { ...good, email: 'sam.rivera+2@stanford.edu' }, { fetch });
    assert.deepEqual(r, { ok: false, fieldErrors: { email: MESSAGES.emailPlus } });
    const r2 = await signUp(db, { ...good, email: 'sam?cc=x@stanford.edu' }, { fetch });
    assert.deepEqual(r2, { ok: false, fieldErrors: { email: MESSAGES.emailCharacters } });
    assert.equal(fetch.calls.length, 0);
    assert.equal((await db.query('select * from users')).length, 0);
  });

  test('name@gsb.stanford.edu and name@stanford.edu are one account', async () => {
    const a = await signUpVerified(db, { ...good, email: 'sam.rivera@gsb.stanford.edu' }, { fetch: fakePwned() });
    assert.equal(a.user.email, 'sam.rivera@stanford.edu');
    const b = await signUp(db, good, { fetch: fakePwned() });
    assert.equal(b.ok, true);
    assert.equal(b.mail.kind, 'already-registered');
    for (const email of ['sam.rivera@stanford.edu', 'SAM.RIVERA@GSB.STANFORD.EDU']) {
      assert.equal((await signIn(db, { email, password: STRONG })).user?.id, a.user.id, email);
    }
    assert.equal((await db.query('select * from users')).length, 1);
  });

  test('the GSB form is stored as @stanford.edu, encrypted', async () => {
    const r = await signUpVerified(db, { ...good, email: 'Sam.Rivera@GSB.stanford.edu' }, { fetch: fakePwned() });
    assert.deepEqual([...(await getContactEmails(db, [r.user.id]))], [[r.user.id, 'sam.rivera@stanford.edu']]);
    const [row] = await db.query('select * from users where id = $1', [r.user.id]);
    assert.equal(row.email, null);
    assert.ok(!JSON.stringify(row).includes('sam.rivera'));
  });

  test('accounts hashed from the address as typed still sign in with either form, and block a second sign-up', async () => {
    // A database from before 002, with plain emails as the old sign-up stored
    // them. db:migrate encrypts each row and hashes its email as it was typed.
    const fresh = wrapPglite(new PGlite());
    const [first, ...rest] = listMigrations();
    assert.equal(first.name, 'db/migrations/foundation/001_users_and_groups.sql');
    await migrate(fresh, [first]);
    const hash = await hashPassword(STRONG);
    const ids = {};
    for (const email of ['solo@gsb.stanford.edu', 'Mixed.Case@Stanford.edu', 'pair@stanford.edu', 'pair@gsb.stanford.edu', 'plus+1@stanford.edu']) {
      [{ id: ids[email] }] = await fresh.query('insert into users (email, name, password_hash) values ($1, $2, $3) returning id', [email, 'X', hash]);
    }
    await fresh.query("insert into sessions (token_hash, user_id, expires_at) values ($1, $2, now() + interval '1 day')", [
      hashToken('old-session'),
      ids['pair@stanford.edu'],
    ]);
    await migrate(fresh, [first, ...rest]);
    assert.deepEqual(await fresh.query('select id from users where email is not null or email_hash is null'), []);

    const signInAs = async (email) => (await signIn(fresh, { email, password: STRONG })).user?.id;
    assert.equal(await signInAs('solo@gsb.stanford.edu'), ids['solo@gsb.stanford.edu']);
    assert.equal(await signInAs('solo@stanford.edu'), ids['solo@gsb.stanford.edu']);
    assert.equal(await signInAs('MIXED.CASE@stanford.edu'), ids['Mixed.Case@Stanford.edu']);
    assert.equal(await signInAs('mixed.case@gsb.stanford.edu'), ids['Mixed.Case@Stanford.edu']);
    // A + tag can't be signed up for any more, but an older account with one still signs in.
    assert.equal(await signInAs('plus+1@stanford.edu'), ids['plus+1@stanford.edu']);
    // When both forms have an account, the canonical one wins.
    assert.equal(await signInAs('pair@gsb.stanford.edu'), ids['pair@stanford.edu']);
    assert.equal(await signInAs('pair@stanford.edu'), ids['pair@stanford.edu']);

    for (const email of ['solo@stanford.edu', 'solo@gsb.stanford.edu', 'mixed.case@gsb.stanford.edu']) {
      const r = await signUp(fresh, { ...good, email }, { fetch: fakePwned() });
      assert.deepEqual([r.ok, r.mail?.kind], [true, 'already-registered'], email);
    }
    assert.equal((await fresh.query('select count(*)::int as n from users'))[0].n, 5);

    // The existing session got a last_seen_at and still works.
    assert.equal((await findSessionUser(fresh, 'old-session'))?.id, ids['pair@stanford.edu']);
    await fresh.close();
  });

  test("the seed marks the old seed's password-less test users as its own, and nobody else", async () => {
    const fresh = wrapPglite(new PGlite());
    const [first, ...rest] = listMigrations();
    await migrate(fresh, [first]);
    const ids = {};
    for (const [email, passwordHash] of [
      ['test.student@stanford.edu', null],
      ['test.admin@stanford.edu', await hashPassword(OTHER)],
      ['real.person@stanford.edu', null],
    ]) {
      [{ id: ids[email] }] = await fresh.query(
        "insert into users (email, name, role, password_hash) values ($1, 'X', 'student', $2) returning id",
        [email, passwordHash],
      );
    }
    await migrate(fresh, [first, ...rest]);
    assert.equal((await fresh.query('select count(*)::int as n from users where seeded'))[0].n, 0);

    const result = await seedUsersAndGroups(fresh, { password: STRONG });
    assert.ok(result.updated.includes('test.student@stanford.edu'));
    assert.deepEqual(result.skipped, ['test.admin@stanford.edu']);
    const seeded = async (id) => (await fresh.query('select seeded from users where id = $1', [id]))[0].seeded;
    assert.equal(await seeded(ids['test.student@stanford.edu']), true);
    assert.equal(await seeded(ids['test.admin@stanford.edu']), false);
    assert.equal(await seeded(ids['real.person@stanford.edu']), false);
    // The old test user now has the seed's name and password. The other test
    // address had a password, so it may be someone's own account and keeps it.
    const student = await signIn(fresh, { email: 'test.student@stanford.edu', password: STRONG });
    assert.deepEqual([student.user?.id, student.user?.name], [ids['test.student@stanford.edu'], 'Sam Rivera']);
    assert.equal((await signIn(fresh, { email: 'test.admin@stanford.edu', password: OTHER })).user?.role, 'student');
    await fresh.close();
  });
});

describe('#51 idle sessions and signing out everywhere', () => {
  let userId;
  beforeEach(async () => {
    userId = (await signUpVerified(db, good, { fetch: fakePwned() })).user.id;
  });
  const lastSeen = async () => (await db.query('select last_seen_at from sessions'))[0].last_seen_at.getTime();

  test('a session unused for 7 days ends, even before its 14 days are up', async () => {
    const idle = await createSession(db, userId, { now: NOW });
    const used = await createSession(db, userId, { now: NOW });
    assert.equal((await findSessionUser(db, used.token, { now: at(6 * DAY) }))?.id, userId);
    assert.equal(await findSessionUser(db, idle.token, { now: at(IDLE_TIMEOUT_MS) }), null);
    // Used on day 6, so it still works on day 12.
    assert.equal((await findSessionUser(db, used.token, { now: at(12 * DAY) }))?.id, userId);
  });

  test('last use is written at most once an hour', async () => {
    const { token } = await createSession(db, userId, { now: NOW });
    await findSessionUser(db, token, { now: at(30 * MIN) });
    assert.equal(await lastSeen(), NOW.getTime());
    await findSessionUser(db, token, { now: at(TOUCH_INTERVAL_MS) });
    assert.equal(await lastSeen(), at(TOUCH_INTERVAL_MS).getTime());
    await findSessionUser(db, token, { now: at(TOUCH_INTERVAL_MS + 59 * MIN) });
    assert.equal(await lastSeen(), at(TOUCH_INTERVAL_MS).getTime());
  });

  test('expired and idle sessions are cleared while someone else uses the site', async () => {
    const other = (await signUpVerified(db, { ...good, email: 'casey@stanford.edu' }, { fetch: fakePwned() })).user.id;
    await createSession(db, other, { now: NOW });
    const { token } = await createSession(db, userId, { now: at(5 * DAY) });
    await findSessionUser(db, token, { now: at(8 * DAY) });
    const left = await db.query('select user_id from sessions');
    assert.deepEqual(left, [{ user_id: userId }]);
  });

  test('signing out everywhere ends every session for that user only', async () => {
    const phone = await createSession(db, userId, { now: NOW });
    const laptop = await createSession(db, userId, { now: NOW });
    const other = (await signUpVerified(db, { ...good, email: 'casey@stanford.edu' }, { fetch: fakePwned() })).user.id;
    const theirs = await createSession(db, other, { now: NOW });
    await revokeUserSessions(db, userId);
    assert.equal(await findSessionUser(db, phone.token, { now: NOW }), null);
    assert.equal(await findSessionUser(db, laptop.token, { now: NOW }), null);
    assert.equal((await findSessionUser(db, theirs.token, { now: NOW }))?.id, other);
  });

  test('lowering a role ends every session, and raising it keeps them', async () => {
    const { token } = await createSession(db, userId, { now: NOW });
    await setUserRole(db, userId, 'group_leader');
    assert.equal((await findSessionUser(db, token, { now: NOW }))?.role, 'group_leader');
    await setUserRole(db, userId, 'admin');
    assert.equal((await findSessionUser(db, token, { now: NOW }))?.role, 'admin');
    await setUserRole(db, userId, 'group_leader');
    assert.equal(await findSessionUser(db, token, { now: NOW }), null);
    assert.equal((await db.query('select role from users where id = $1', [userId]))[0].role, 'group_leader');
  });

  test('a new password ends every session', async () => {
    const { token } = await createSession(db, userId, { now: NOW });
    await setPasswordHash(db, userId, await hashPassword(OTHER));
    assert.equal(await findSessionUser(db, token, { now: NOW }), null);
    assert.equal((await signIn(db, { email: good.email, password: OTHER })).ok, true);
    assert.equal((await signIn(db, { email: good.email, password: STRONG })).ok, false);
  });
});
