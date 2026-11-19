// Email ownership at sign-up (#42, SA-02) and no account enumeration from
// sign-up (#50, SA-10). PGlite in memory, a fake Pwned Passwords API and a
// fake Resend: never touches .data/, a DATABASE_URL database or the network.
import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';

import { wrapPglite } from '../../lib/db/db.ts';
import { listMigrations, migrate } from '../../lib/db/migrate.ts';
import { seedUsersAndGroups } from '../../lib/db/seed.ts';
import { MESSAGES, resendVerification, signIn, signUp } from '../../lib/auth/accounts.ts';
import { createSession, findSessionUser, hashToken } from '../../lib/auth/session.ts';
import { hashPassword } from '../../lib/auth/password.ts';
import {
  VERIFY_MESSAGES,
  VERIFY_TTL_MS,
  completeVerification,
  issueVerificationToken,
  linkState,
} from '../../lib/auth/verification.ts';
import { RESEND_URL, appBaseUrl, mailProblem, sendMail, verificationMail } from '../../lib/auth/mailer.ts';
import { signUpVerified, tokenFrom } from './verify-helpers.js';

const STRONG = 'quartz-lantern-figure-ochre-71';
const OTHER = 'velvet-harbor-compass-thistle-38';
const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const NOW = new Date('2026-11-18T20:00:00Z');
const at = (ms) => new Date(NOW.getTime() + ms);
const DEV = {}; // No NODE_ENV and no Resend key: links go to the console.

const okFetch = async () => new Response('');
const good = { name: 'Sam Rivera', email: 'sam.rivera@stanford.edu', password: STRONG };
const up = (db, input = good, opts = {}) => signUp(db, input, { fetch: okFetch, now: NOW, env: DEV, ...opts });
const finish = (db, mail, password = STRONG, opts = {}) =>
  completeVerification(db, { token: tokenFrom(mail), password }, { now: NOW, ...opts });

let db;
beforeEach(async () => {
  db = wrapPglite(new PGlite());
  await migrate(db);
});
afterEach(() => db.close());

describe('#42 sign-up proves the student owns the address', () => {
  test('sign-up starts no session, and the account cannot sign in until the link is opened', async () => {
    const r = await up(db);
    assert.equal(r.ok, true);
    assert.deepEqual(await db.query('select * from sessions'), []);
    const before = await signIn(db, { email: good.email, password: STRONG }, { now: NOW });
    // The same answer as a wrong password, so sign-in doesn't reveal it.
    assert.deepEqual(before, { ok: false, formError: MESSAGES.signInFailed });

    const v = await finish(db, r.mail);
    assert.equal(v.ok, true);
    assert.deepEqual([v.user.email, v.user.name, v.user.role], [good.email, good.name, 'student']);
    const [row] = await db.query('select email_verified_at from users');
    assert.equal(row.email_verified_at.getTime(), NOW.getTime());
    assert.equal((await signIn(db, { email: good.email, password: STRONG }, { now: NOW })).ok, true);
  });

  test('the link is random, stored only as a SHA-256, and points at /verify-email on the trusted base URL', async () => {
    const r = await up(db, good, { env: { APP_URL: 'https://gsb-os.example.edu/' } });
    const url = new URL(r.mail.link);
    assert.equal(url.origin + url.pathname, 'https://gsb-os.example.edu/verify-email');
    const token = url.searchParams.get('token');
    assert.equal(Buffer.from(token, 'base64url').length, 32);
    const rows = await db.query('select * from email_verification_tokens');
    assert.equal(rows.length, 1);
    assert.equal(rows[0].token_hash, hashToken(token));
    assert.ok(!JSON.stringify(rows).includes(token));
    assert.equal(rows[0].expires_at.getTime(), NOW.getTime() + VERIFY_TTL_MS);
    assert.equal(VERIFY_TTL_MS, 30 * MIN);
    assert.ok(r.mail.text.includes(r.mail.link));
  });

  test('opening the page does not use the link; a wrong password does not either', async () => {
    const r = await up(db);
    const token = tokenFrom(r.mail);
    assert.equal(await linkState(db, token, { now: NOW }), 'ok');
    assert.equal(await linkState(db, token, { now: NOW }), 'ok');
    assert.deepEqual(await finish(db, r.mail, 'not-my-password'), { ok: false, passwordError: VERIFY_MESSAGES.passwordWrong });
    assert.deepEqual(await finish(db, r.mail, ''), { ok: false, passwordError: VERIFY_MESSAGES.passwordMissing });
    assert.equal(await linkState(db, token, { now: NOW }), 'ok');
    assert.equal((await finish(db, r.mail)).ok, true);
  });

  test('a link works once', async () => {
    const r = await up(db);
    assert.equal((await finish(db, r.mail)).ok, true);
    assert.deepEqual(await finish(db, r.mail), { ok: false, link: 'used' });
    assert.equal(await linkState(db, tokenFrom(r.mail), { now: NOW }), 'used');
  });

  test('two tabs finishing at once: only one gets in', async () => {
    const r = await up(db);
    const results = await Promise.all([finish(db, r.mail), finish(db, r.mail)]);
    assert.equal(results.filter((x) => x.ok).length, 1);
  });

  test('a link expires after 30 minutes', async () => {
    const r = await up(db);
    assert.equal(await linkState(db, tokenFrom(r.mail), { now: at(30 * MIN - 1000) }), 'ok');
    assert.equal(await linkState(db, tokenFrom(r.mail), { now: at(30 * MIN) }), 'expired');
    assert.deepEqual(await finish(db, r.mail, STRONG, { now: at(30 * MIN) }), { ok: false, link: 'expired' });
    assert.equal((await signIn(db, { email: good.email, password: STRONG }, { now: at(31 * MIN) })).ok, false);
  });

  test('unknown, malformed and tampered tokens are "unknown"', async () => {
    const r = await up(db);
    const token = tokenFrom(r.mail);
    for (const t of [undefined, null, '', 'nope', `${token}x`, token.slice(1), hashToken(token), ['a'], 'a'.repeat(43)]) {
      assert.equal(await linkState(db, t, { now: NOW }), 'unknown', String(t));
      const v = await completeVerification(db, { token: t, password: STRONG }, { now: NOW });
      assert.deepEqual(v, { ok: false, link: 'unknown' }, String(t));
    }
  });

  test('five wrong passwords lock that link for 15 minutes, and per-IP tries are limited too', async () => {
    const r = await up(db);
    for (let i = 0; i < 5; i++) assert.ok((await finish(db, r.mail, `wrong-${i}`)).passwordError);
    const locked = await finish(db, r.mail);
    assert.deepEqual(locked, { ok: false, formError: 'Too many attempts. Try again in 15 minutes.' });
    assert.equal((await finish(db, r.mail, STRONG, { now: at(15 * MIN) })).ok, true);

    for (let i = 0; i < 10; i++) {
      await completeVerification(db, { token: 'x', password: 'y' }, { ip: '203.0.113.7', now: NOW });
    }
    const byIp = await completeVerification(db, { token: 'x', password: 'y' }, { ip: '203.0.113.7', now: NOW });
    assert.match(byIp.formError, /^Too many attempts/);
  });

  test('finishing deletes the other links, and the account keeps working with sign-in', async () => {
    const first = await up(db);
    const again = await resendVerification(db, { email: good.email }, { now: NOW, env: DEV });
    assert.equal((await db.query('select * from email_verification_tokens')).length, 2);
    assert.equal((await finish(db, again.mail)).ok, true);
    assert.deepEqual(await finish(db, first.mail), { ok: false, link: 'unknown' });
    assert.equal((await db.query('select * from email_verification_tokens')).length, 1);
  });

  test("someone who signed up with a classmate's address first can't take the account over", async () => {
    // The attacker signs up first; the link goes to the classmate's inbox.
    const attacker = await up(db, { ...good, name: 'Not Sam', password: OTHER });
    // The classmate signs up for real, which replaces the name and password.
    const owner = await up(db);
    assert.equal(owner.mail.kind, 'verify');
    assert.equal((await db.query('select * from users')).length, 1);
    // Even the attacker's link (in the owner's inbox) only works with the owner's password.
    assert.deepEqual(await finish(db, attacker.mail, OTHER), { ok: false, passwordError: VERIFY_MESSAGES.passwordWrong });
    const v = await finish(db, attacker.mail, STRONG);
    assert.equal(v.ok, true);
    assert.equal(v.user.name, 'Sam Rivera');
    assert.equal((await signIn(db, { email: good.email, password: OTHER }, { now: NOW })).ok, false);
    assert.equal((await signIn(db, { email: good.email, password: STRONG }, { now: NOW })).ok, true);
  });

  test('a session for an unverified account finds nobody', async () => {
    await up(db);
    const [{ id }] = await db.query('select id from users');
    const { token } = await createSession(db, id, { now: NOW });
    assert.equal(await findSessionUser(db, token, { now: NOW }), null);
  });

  test('deleting a user deletes their links (tests/auth/delete-account.test.js covers deleteAccount)', async () => {
    const r = await up(db);
    const [{ id }] = await db.query('select id from users');
    await issueVerificationToken(db, id, { now: NOW });
    await db.query('delete from users where id = $1', [id]);
    assert.deepEqual(await db.query('select * from email_verification_tokens'), []);
    assert.equal(await linkState(db, tokenFrom(r.mail), { now: NOW }), 'unknown');
  });

  test('expired links are cleaned up a day later', async () => {
    await up(db);
    const [{ id }] = await db.query('select id from users');
    await issueVerificationToken(db, id, { now: at(25 * HOUR) });
    assert.equal((await db.query('select * from email_verification_tokens')).length, 1);
  });

  test('without a way to send email in production, sign-up fails closed and creates nothing', async (t) => {
    t.mock.method(console, 'error', () => {});
    const fetch = okFetch;
    for (const env of [{ NODE_ENV: 'production', APP_URL: 'https://x.example.edu' }, { NODE_ENV: 'production', RESEND_API_KEY: 'k', MAIL_FROM: 'a@b.c' }]) {
      const r = await signUp(db, good, { fetch, now: NOW, env });
      assert.deepEqual(r, { ok: false, fieldErrors: {}, formError: MESSAGES.mailUnavailable });
    }
    assert.deepEqual(await db.query('select * from users'), []);
    const resend = await resendVerification(db, { email: good.email }, { now: NOW, env: { NODE_ENV: 'production' } });
    assert.equal(resend.formError, MESSAGES.mailUnavailable);
  });
});

describe('#50 sign-up never says whether an account exists', () => {
  test('a verified address gets the same answer, and its owner gets a sign-in note instead of a link', async () => {
    await signUpVerified(db, good, { fetch: okFetch, now: NOW, env: DEV });
    const fresh = await up(db, { ...good, email: 'casey@stanford.edu' });
    const taken = await up(db, { ...good, name: 'Someone Else', password: OTHER });
    // The page sees the same shape either way: ok, and where to look.
    assert.deepEqual(Object.keys(taken).sort(), Object.keys(fresh).sort());
    assert.equal(taken.ok, true);
    assert.equal(taken.email, good.email);
    assert.equal(taken.mail.kind, 'already-registered');
    assert.equal(taken.mail.to, good.email);
    assert.equal(new URL(taken.mail.link).pathname, '/sign-in');
    assert.match(taken.mail.text, /already have an account/);
    assert.equal(fresh.mail.kind, 'verify');
    // Nothing about the existing account changed, and no link was made for it.
    assert.equal((await signIn(db, { email: good.email, password: STRONG }, { now: NOW })).user?.name, 'Sam Rivera');
    assert.equal((await signIn(db, { email: good.email, password: OTHER }, { now: NOW })).ok, false);
    const [{ n }] = await db.query(
      'select count(*)::int as n from email_verification_tokens t join users u on u.id = t.user_id where u.email_verified_at is not null and t.used_at is null',
    );
    assert.equal(n, 0);
  });

  test('a weak or leaked password gets the same error whether or not the account exists', async () => {
    await signUpVerified(db, good, { fetch: okFetch, now: NOW, env: DEV });
    for (const email of [good.email, 'casey@stanford.edu']) {
      const r = await up(db, { ...good, email, password: 'password1' });
      assert.deepEqual(r, { ok: false, fieldErrors: { password: MESSAGES.passwordWeak } }, email);
    }
  });

  test('the "already have an account" message is gone from the code', () => {
    assert.equal('emailTaken' in MESSAGES, false);
  });

  test('"Send the link again" answers the same for every address, and emails only real sign-ups', async () => {
    await signUpVerified(db, good, { fetch: okFetch, now: NOW, env: DEV });
    await up(db, { ...good, email: 'casey@stanford.edu' });
    const none = await resendVerification(db, { email: 'nobody@stanford.edu' }, { now: NOW, env: DEV });
    const pending = await resendVerification(db, { email: 'Casey@GSB.stanford.edu' }, { now: NOW, env: DEV });
    const verified = await resendVerification(db, { email: good.email }, { now: NOW, env: DEV });
    for (const r of [none, pending, verified]) assert.deepEqual(Object.keys(r).sort(), ['email', 'mail', 'ok']);
    assert.equal(none.mail, null);
    assert.equal(pending.mail.kind, 'verify');
    assert.equal(pending.mail.to, 'casey@stanford.edu');
    assert.equal(verified.mail.kind, 'already-registered');
    // The new link works with the password chosen at sign-up.
    assert.equal((await finish(db, pending.mail)).ok, true);
  });

  test('"Send the link again" checks the address and is limited to 3 per email per hour', async () => {
    assert.deepEqual(await resendVerification(db, { email: 'sam@gmail.com' }, { now: NOW, env: DEV }), {
      ok: false,
      fieldErrors: { email: MESSAGES.emailNotStanford },
    });
    await up(db);
    for (let i = 0; i < 3; i++) {
      assert.equal((await resendVerification(db, { email: good.email }, { ip: `198.51.100.${i}`, now: NOW, env: DEV })).ok, true);
    }
    const r = await resendVerification(db, { email: good.email }, { ip: '198.51.100.9', now: NOW, env: DEV });
    assert.deepEqual(r, { ok: false, fieldErrors: {}, formError: 'Too many attempts. Try again in 1 hour.' });
  });
});

describe('migration 005', () => {
  test('existing accounts are marked verified, so nobody is locked out', async () => {
    const fresh = wrapPglite(new PGlite());
    const all = listMigrations();
    const before = all.filter((m) => !m.name.includes('/foundation/005_'));
    await migrate(fresh, before);
    // An account signed up before this migration, as a plain row that
    // db:migrate encrypts (the same path as the #49 tests).
    await fresh.query('insert into users (email, name, password_hash) values ($1, $2, $3)', [
      good.email,
      good.name,
      await hashPassword(STRONG),
    ]);
    await migrate(fresh, all);
    const rows = await fresh.query('select email_verified_at from users');
    assert.equal(rows.length, 1);
    assert.notEqual(rows[0].email_verified_at, null);
    assert.equal((await signIn(fresh, { email: good.email, password: STRONG })).user?.name, good.name);
    // And signing up again with it gets the "already have an account" note.
    const again = await signUp(fresh, good, { fetch: okFetch, now: NOW, env: DEV });
    assert.equal(again.mail.kind, 'already-registered');
    await fresh.close();
  });

  test('seed users are verified', async () => {
    await seedUsersAndGroups(db, { password: STRONG });
    assert.equal((await db.query('select count(*)::int as n from users where email_verified_at is null'))[0].n, 0);
  });
});

describe('mailer', () => {
  test('the base URL comes from APP_URL or Vercel, never from a request', () => {
    assert.equal(appBaseUrl({ APP_URL: 'https://gsb-os-one.vercel.app/' }), 'https://gsb-os-one.vercel.app');
    assert.equal(
      appBaseUrl({ NODE_ENV: 'production', VERCEL_ENV: 'production', VERCEL_PROJECT_PRODUCTION_URL: 'gsb-os-one.vercel.app', VERCEL_URL: 'gsb-os-abc.vercel.app' }),
      'https://gsb-os-one.vercel.app',
    );
    assert.equal(appBaseUrl({ NODE_ENV: 'production', VERCEL_ENV: 'preview', VERCEL_URL: 'gsb-os-abc.vercel.app' }), 'https://gsb-os-abc.vercel.app');
    assert.equal(appBaseUrl({}), 'http://127.0.0.1:3000');
    assert.equal(appBaseUrl({ NODE_ENV: 'production' }), null);
    // Production links must be https, and odd values are refused.
    assert.equal(appBaseUrl({ NODE_ENV: 'production', APP_URL: 'http://gsb-os.example.edu' }), null);
    assert.equal(appBaseUrl({ APP_URL: 'https://user:pw@evil.example' }), null);
    assert.equal(appBaseUrl({ APP_URL: 'javascript:alert(1)' }), null);
  });

  test('mailProblem: fine in dev without a key, refused in production without one', () => {
    assert.equal(mailProblem({}), null);
    assert.equal(mailProblem({ RESEND_API_KEY: 'k', MAIL_FROM: 'GSB OS <no-reply@example.edu>', NODE_ENV: 'production', APP_URL: 'https://x.example.edu' }), null);
    assert.equal(typeof mailProblem({ NODE_ENV: 'production', APP_URL: 'https://x.example.edu' }), 'string');
    assert.equal(typeof mailProblem({ VERCEL_ENV: 'preview', VERCEL_URL: 'x.vercel.app' }), 'string');
  });

  test('with a key, sends one POST to Resend with plain fetch', async () => {
    const calls = [];
    const fetch = async (url, init) => {
      calls.push({ url, init });
      return new Response('{"id":"1"}', { status: 200 });
    };
    const mail = verificationMail('sam@stanford.edu', 'https://x.example.edu/verify-email?token=abc', 30);
    const env = { RESEND_API_KEY: 'test-key', MAIL_FROM: 'GSB OS <no-reply@example.edu>', NODE_ENV: 'production' };
    await sendMail(mail, { fetch, env });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, RESEND_URL);
    assert.equal(calls[0].init.method, 'POST');
    assert.equal(calls[0].init.headers.Authorization, 'Bearer test-key');
    const body = JSON.parse(calls[0].init.body);
    assert.deepEqual(body.to, ['sam@stanford.edu']);
    assert.equal(body.from, env.MAIL_FROM);
    assert.equal(body.subject, 'Finish signing up for GSB OS');
    assert.ok(body.text.includes('https://x.example.edu/verify-email?token=abc'));
    assert.ok(!body.text.includes('!'));
  });

  test('a Resend error throws, so the caller can log it', async () => {
    const env = { RESEND_API_KEY: 'k', MAIL_FROM: 'a@example.edu' };
    const mail = verificationMail('sam@stanford.edu', 'https://x/verify-email?token=abc', 30);
    await assert.rejects(sendMail(mail, { fetch: async () => new Response('', { status: 422 }), env }), /Resend answered 422/);
  });

  test('without a key: logs the link in dev, refuses in production', async (t) => {
    const log = t.mock.method(console, 'log', () => {});
    const mail = verificationMail('sam@stanford.edu', 'http://127.0.0.1:3000/verify-email?token=abc', 30);
    let fetched = false;
    await sendMail(mail, { fetch: async () => ((fetched = true), new Response('')), env: {} });
    assert.equal(fetched, false);
    assert.equal(log.mock.calls[0].arguments[0], 'Dev: verification link for sam@stanford.edu: http://127.0.0.1:3000/verify-email?token=abc');
    await assert.rejects(sendMail(mail, { env: { NODE_ENV: 'production' } }));
  });

  test('the test outbox is written only outside production and Vercel', async (t) => {
    t.mock.method(console, 'log', () => {});
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsb-outbox-'));
    try {
      const mail = verificationMail('sam@stanford.edu', 'http://127.0.0.1:3000/verify-email?token=abc', 30);
      await sendMail(mail, { env: { MAIL_DEV_OUTBOX: dir } });
      assert.equal(fs.readdirSync(dir).length, 1);
      await sendMail(mail, { env: { MAIL_DEV_OUTBOX: dir, VERCEL: '1' } });
      await assert.rejects(sendMail(mail, { env: { MAIL_DEV_OUTBOX: dir, NODE_ENV: 'production' } }));
      assert.equal(fs.readdirSync(dir).length, 1);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

