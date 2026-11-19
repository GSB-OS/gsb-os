// Sign-up, sign-in and sessions against a real Postgres (PGlite, in memory),
// with the Pwned Passwords API replaced by a fake fetch. Never touches .data/,
// a DATABASE_URL database or the network.
import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

import { wrapPglite } from '../../lib/db/db.ts';
import { migrate } from '../../lib/db/migrate.ts';
import { seedUsersAndGroups } from '../../lib/db/seed.ts';
import { SEED_USERS } from '../../lib/db/seed-data.ts';
import { signUp, signIn, MESSAGES } from '../../lib/auth/accounts.ts';
import { createSession, findSessionUser, deleteSession, hashToken, SESSION_TTL_MS } from '../../lib/auth/session.ts';
import { signUpVerified } from './verify-helpers.js';

const STRONG = 'quartz-lantern-figure-ochre-71';
const sha1 = (s) => crypto.createHash('sha1').update(s, 'utf8').digest('hex').toUpperCase();

/** A fake Pwned Passwords API: `leaked` maps passwords to breach counts. */
function fakePwned({ leaked = {}, status = 200 } = {}) {
  const calls = [];
  const fetch = async (url) => {
    calls.push(url);
    const prefix = String(url).slice(-5);
    const lines = Object.entries(leaked)
      .filter(([pw]) => sha1(pw).startsWith(prefix))
      .map(([pw, n]) => `${sha1(pw).slice(5)}:${n}`);
    return new Response(lines.join('\r\n'), { status });
  };
  fetch.calls = calls;
  return fetch;
}

const good = { name: 'Sam Rivera', email: 'sam.rivera@stanford.edu', password: STRONG };

describe('accounts', () => {
  let db;
  beforeEach(async () => {
    db = wrapPglite(new PGlite());
    await migrate(db);
  });
  afterEach(() => db.close());

  describe('sign up', () => {
    test('creates an unverified student account, stores only a hash of the password, and emails a link', async () => {
      const r = await signUp(db, good, { fetch: fakePwned() });
      assert.equal(r.ok, true);
      assert.equal(r.email, good.email);
      assert.equal(r.mail.kind, 'verify');
      assert.equal(r.mail.to, good.email);
      assert.equal('user' in r, false);
      const [row] = await db.query('select * from users');
      assert.equal(row.role, 'student');
      assert.equal(row.email_verified_at, null);
      assert.deepEqual(await db.query('select * from sessions'), []);
      assert.match(row.password_hash, /^\$argon2id\$/);
      assert.ok(!JSON.stringify(row).includes(STRONG));
      // Email and name are stored only encrypted.
      assert.equal(row.email, null);
      assert.equal(row.name, null);
      for (const plain of ['sam.rivera', 'Sam', 'Rivera']) assert.ok(!JSON.stringify(row).includes(plain), plain);
    });

    test('a GSB address works too, stored lowercase, trimmed and as @stanford.edu', async () => {
      const r = await signUp(db, { ...good, email: '  Sam.Rivera@GSB.Stanford.edu ' }, { fetch: fakePwned() });
      assert.equal(r.ok, true);
      assert.equal(r.email, 'sam.rivera@stanford.edu');
      assert.equal(r.mail.to, 'sam.rivera@stanford.edu');
    });

    test('anyone asking for another role still gets student', async () => {
      const r = await signUpVerified(db, { ...good, role: 'admin' }, { fetch: fakePwned() });
      assert.equal(r.user.role, 'student');
    });

    test('only Stanford addresses', async () => {
      for (const email of ['sam@gmail.com', 'sam@stanford.edu.evil.com', 'sam@cs.stanford.edu']) {
        const r = await signUp(db, { ...good, email }, { fetch: fakePwned() });
        assert.deepEqual(r, { ok: false, fieldErrors: { email: MESSAGES.emailNotStanford } }, email);
      }
      assert.equal((await db.query('select * from users')).length, 0);
    });

    test('missing fields each get their own message', async () => {
      const r = await signUp(db, { name: '  ', email: '', password: '' }, { fetch: fakePwned() });
      assert.deepEqual(r, {
        ok: false,
        fieldErrors: { name: MESSAGES.nameMissing, email: MESSAGES.emailMissing, password: MESSAGES.passwordMissing },
      });
    });

    test('non-string input is treated as missing, not crashed on', async () => {
      const r = await signUp(db, { name: ['x'], email: { a: 1 }, password: 42 }, { fetch: fakePwned() });
      assert.equal(r.ok, false);
      assert.deepEqual(Object.keys(r.fieldErrors).sort(), ['email', 'name', 'password']);
    });

    test('too-long names and passwords are refused', async () => {
      const r = await signUp(db, { ...good, name: 'x'.repeat(101), password: 'y'.repeat(257) }, { fetch: fakePwned() });
      assert.deepEqual(r.fieldErrors, { name: MESSAGES.nameTooLong, password: MESSAGES.passwordTooLong });
    });

    test('a weak password is refused without asking the breach list', async () => {
      const fetch = fakePwned();
      const r = await signUp(db, { ...good, password: 'password1' }, { fetch });
      assert.deepEqual(r, { ok: false, fieldErrors: { password: MESSAGES.passwordWeak } });
      assert.equal(fetch.calls.length, 0);
    });

    test('the email and name count against the password', async () => {
      // Rates 3 for a stranger, but 1 once zxcvbn knows the email.
      const password = 'sam.rivera.1';
      assert.equal((await signUp(db, { ...good, email: 'casey@stanford.edu', name: 'Casey Park', password }, { fetch: fakePwned() })).ok, true);
      const r = await signUp(db, { ...good, password }, { fetch: fakePwned() });
      assert.deepEqual(r.fieldErrors, { password: MESSAGES.passwordWeak });
    });

    test('a leaked password is refused', async () => {
      const r = await signUp(db, good, { fetch: fakePwned({ leaked: { [STRONG]: 7 } }) });
      assert.deepEqual(r, { ok: false, fieldErrors: { password: MESSAGES.passwordPwned } });
    });

    test('if the breach list is down, sign-up is refused, not let through unchecked', async (t) => {
      t.mock.method(console, 'error', () => {});
      const r = await signUp(db, good, { fetch: fakePwned({ status: 503 }) });
      assert.deepEqual(r, { ok: false, fieldErrors: {}, formError: MESSAGES.screenUnavailable });
      assert.equal((await db.query('select * from users')).length, 0);
    });

    test('one account per email, ignoring case', async () => {
      await signUpVerified(db, good, { fetch: fakePwned() });
      const r = await signUp(db, { ...good, email: 'SAM.RIVERA@stanford.edu', password: `${STRONG}-new` }, { fetch: fakePwned() });
      assert.equal(r.ok, true);
      assert.equal((await db.query('select * from users')).length, 1);
      // The password didn't change.
      assert.equal((await signIn(db, { email: good.email, password: STRONG })).ok, true);
    });

    test('the database refuses unknown roles, duplicate email hashes and half-encrypted rows', async () => {
      await signUp(db, good, { fetch: fakePwned() });
      const [row] = await db.query('select * from users');
      const cols = 'email_hash, email_enc, name_enc, data_key, role';
      const vals = [row.email_hash, row.email_enc, row.name_enc, row.data_key];
      await assert.rejects(db.query(`insert into users (${cols}) values ($1, $2, $3, $4, 'student')`, vals));
      await assert.rejects(db.query(`insert into users (${cols}) values ('h', $2, $3, $4, 'owner')`, vals));
      await assert.rejects(db.query(`insert into users (${cols}) values ('h', $2, null, $4, 'student')`, vals));
      await assert.rejects(db.query(`insert into users (email, ${cols}) values ('x@stanford.edu', 'h', $2, $3, $4, 'student')`, vals));
    });
  });

  describe('sign in', () => {
    beforeEach(async () => {
      await signUpVerified(db, good, { fetch: fakePwned() });
    });

    test('the right email and password', async () => {
      const r = await signIn(db, { email: good.email, password: STRONG });
      assert.equal(r.ok, true);
      assert.equal(r.user.email, good.email);
      assert.deepEqual(Object.keys(r.user).sort(), ['email', 'id', 'name', 'role']);
    });

    test('email in any case, with spaces around', async () => {
      assert.equal((await signIn(db, { email: '  SAM.Rivera@Stanford.edu ', password: STRONG })).user?.email, good.email);
    });

    test('wrong password, unknown email, or bad input: null', async () => {
      for (const input of [
        { email: good.email, password: `${STRONG}x` },
        { email: good.email, password: '' },
        { email: 'nobody@stanford.edu', password: STRONG },
        { email: good.email, password: 'z'.repeat(1000) },
        { email: undefined, password: STRONG },
        { email: good.email, password: null },
      ]) {
        assert.deepEqual(await signIn(db, input), { ok: false, formError: MESSAGES.signInFailed }, JSON.stringify(input).slice(0, 80));
      }
    });

    test('seed users without a password can never sign in', async () => {
      await seedUsersAndGroups(db);
      for (const password of ['', 'null', STRONG]) {
        assert.equal((await signIn(db, { email: 'test.student@stanford.edu', password })).ok, false);
      }
    });

    test('seed users sign in with the seed password, and reseeding without one keeps it', async () => {
      await seedUsersAndGroups(db, { password: STRONG });
      await seedUsersAndGroups(db);
      for (const u of SEED_USERS) {
        const r = await signIn(db, { email: u.email, password: STRONG });
        assert.equal(r.user?.role, u.role, u.email);
      }
    });
  });

  describe('sessions', () => {
    let userId;
    const now = new Date('2026-11-17T20:00:00Z');
    beforeEach(async () => {
      userId = (await signUpVerified(db, good, { fetch: fakePwned() })).user.id;
    });

    test('a new session finds its user; the token itself is never stored', async () => {
      const { token, expiresAt } = await createSession(db, userId, { now });
      assert.equal(expiresAt.getTime(), now.getTime() + SESSION_TTL_MS);
      assert.equal((await findSessionUser(db, token, { now }))?.id, userId);
      const rows = await db.query('select token_hash from sessions');
      assert.deepEqual(rows, [{ token_hash: hashToken(token) }]);
      assert.ok(!JSON.stringify(rows).includes(token));
    });

    test('tokens are long and random', async () => {
      const a = (await createSession(db, userId, { now })).token;
      const b = (await createSession(db, userId, { now })).token;
      assert.notEqual(a, b);
      assert.ok(Buffer.from(a, 'base64url').length >= 32);
    });

    test('unknown, missing or tampered tokens find nobody', async () => {
      const { token } = await createSession(db, userId, { now });
      for (const t of [undefined, '', 'nope', `${token}x`, token.slice(1), hashToken(token)]) {
        assert.equal(await findSessionUser(db, t, { now }), null, String(t));
      }
    });

    test('sessions expire after 14 days, and expired ones are cleared on the next sign-in', async () => {
      const { token } = await createSession(db, userId, { now });
      const justBefore = new Date(now.getTime() + SESSION_TTL_MS - 1000);
      const after = new Date(now.getTime() + SESSION_TTL_MS);
      // Used every few days, so the idle timeout never ends it first.
      for (let day = 3; day < 14; day += 3) {
        await findSessionUser(db, token, { now: new Date(now.getTime() + day * 24 * 60 * 60 * 1000) });
      }
      assert.equal((await findSessionUser(db, token, { now: justBefore }))?.id, userId);
      assert.equal(await findSessionUser(db, token, { now: after }), null);
      await createSession(db, userId, { now: after });
      assert.equal((await db.query('select * from sessions')).length, 1);
    });

    test('signing out ends that session only', async () => {
      const phone = await createSession(db, userId, { now });
      const laptop = await createSession(db, userId, { now });
      await deleteSession(db, phone.token);
      assert.equal(await findSessionUser(db, phone.token, { now }), null);
      assert.equal((await findSessionUser(db, laptop.token, { now }))?.id, userId);
      await deleteSession(db, undefined);
    });

    test('a role change shows up on the next request', async () => {
      const { token } = await createSession(db, userId, { now });
      await db.query("update users set role = 'group_leader' where id = $1", [userId]);
      assert.equal((await findSessionUser(db, token, { now }))?.role, 'group_leader');
    });

    test('deleting an account deletes its sessions', async () => {
      const { token } = await createSession(db, userId, { now });
      await db.query('delete from users where id = $1', [userId]);
      assert.equal((await db.query('select * from sessions')).length, 0);
      assert.equal(await findSessionUser(db, token, { now }), null);
    });
  });
});
