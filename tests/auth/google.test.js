// "Sign in with Google" (lib/auth/google.ts, lib/auth/google-account.ts), with
// a pretend Google that signs real tokens with its own key. Never uses the network.
import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

import { wrapPglite } from '../../lib/db/db.ts';
import { migrate } from '../../lib/db/migrate.ts';
import { insertUser, findUserByEmail } from '../../lib/db/users.ts';
import { hashPassword } from '../../lib/auth/password.ts';
import { signIn } from '../../lib/auth/accounts.ts';
import { isPublicPath, safeNextPath } from '../../lib/auth/cookie.ts';
import { createSession, findSessionUser, isRecentSession, RECENT_SIGN_IN_MS } from '../../lib/auth/session.ts';
import { accountForGoogle } from '../../lib/auth/google-account.ts';
import { signInTestUser, testSignInAllowed } from '../../lib/auth/test-sign-in.ts';
import {
  AUTHORIZE_URL, KEYS_URL, OAUTH_TTL_MS, TOKEN_URL,
  decodeAttempt, encodeAttempt, finishSignIn, googleConfig, googleMessage, siteBase, startSignIn, stanfordIdentity,
} from '../../lib/auth/google.ts';

const NOW = new Date('2026-12-01T20:00:00Z');
const at = { now: NOW };
const CONFIG = { clientId: 'client-1', clientSecret: 'not-a-real-secret', base: 'http://127.0.0.1:3000' };
const key = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const otherKey = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function jwt(claims, { header = {}, signWith = key.privateKey } = {}) {
  const body = `${b64({ alg: 'RS256', kid: 'k1', ...header })}.${b64(claims)}`;
  return `${body}.${crypto.sign('RSA-SHA256', Buffer.from(body), signWith).toString('base64url')}`;
}
const claimsFor = (attempt, over = {}) => ({
  iss: 'https://accounts.google.com', aud: CONFIG.clientId, azp: CONFIG.clientId, sub: '1',
  iat: NOW.getTime() / 1000, exp: NOW.getTime() / 1000 + 3600, nonce: attempt.nonce,
  email: 'sam.rivera@stanford.edu', email_verified: true, hd: 'stanford.edu', name: 'Sam Rivera', ...over,
});

/** A pretend Google: answers the token and key endpoints, and records what was sent. */
function fakeGoogle(token, { tokenStatus = 200, keysStatus = 200 } = {}) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    if (String(url) === TOKEN_URL) return Response.json(tokenStatus === 200 ? { id_token: token } : { error: 'x' }, { status: tokenStatus });
    if (String(url) === KEYS_URL) {
      return Response.json({ keys: [{ ...key.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' }] }, { status: keysStatus });
    }
    throw new Error(`unexpected request to ${url}`);
  };
  fetch.calls = calls;
  return fetch;
}

const answer = (attempt, over = {}) => new URLSearchParams({ state: attempt.state, code: 'code-1', ...over });

/** Runs a whole sign-in with these claims. */
async function run(over = {}, opts = {}) {
  const { attempt } = startSignIn(CONFIG, '/events', at);
  const fetch = fakeGoogle(opts.token?.(attempt) ?? jwt(claimsFor(attempt, over), opts.jwt), opts);
  return { attempt, fetch, result: await finishSignIn(CONFIG, attempt, answer(attempt), { fetch, ...at }) };
}

/** Silences the expected "Google sign-in failed" log and returns what was logged. */
async function quietly(fn) {
  const original = console.error;
  const lines = [];
  console.error = (...args) => lines.push(args.join(' '));
  try {
    return { value: await fn(), lines };
  } finally {
    console.error = original;
  }
}

/** Whether the account still has a password. */
async function hasPassword(db, id) {
  return (await db.query('select password_hash is not null as has from users where id = $1', [id]))[0].has;
}

describe('where Google sends people back', () => {
  const base = (env, origin) => siteBase(env, origin);
  test('locally: 127.0.0.1, or localhost if that is what they opened', () => {
    assert.equal(base({}), 'http://127.0.0.1:3000');
    assert.equal(base({}, 'http://localhost:3000'), 'http://localhost:3000');
    assert.equal(base({}, 'http://evil.example'), 'http://127.0.0.1:3000');
  });
  test('production: the production domain, whatever Host the request had', () => {
    const env = { NODE_ENV: 'production', VERCEL: '1', VERCEL_ENV: 'production', VERCEL_PROJECT_PRODUCTION_URL: 'gsb-os-one.vercel.app' };
    assert.equal(base(env, 'http://evil.example'), 'https://gsb-os-one.vercel.app');
    assert.equal(base(env, 'http://localhost:3000'), 'https://gsb-os-one.vercel.app');
  });
  test('previews, and a production server with no known address: off', () => {
    assert.equal(base({ NODE_ENV: 'production', VERCEL: '1', VERCEL_ENV: 'preview', VERCEL_URL: 'x.vercel.app' }), null);
    assert.equal(base({ NODE_ENV: 'production' }), null);
  });
  test('APP_URL wins, but a deployment only takes https, and a broken one turns it off', () => {
    assert.equal(base({ APP_URL: 'https://gsbos.example/' }), 'https://gsbos.example');
    assert.equal(base({ APP_URL: 'http://127.0.0.1:4000' }), 'http://127.0.0.1:4000');
    assert.equal(base({ NODE_ENV: 'production', APP_URL: 'http://gsbos.example' }), null);
    assert.equal(base({ APP_URL: 'nonsense' }), null);
  });
  test('without an ID and a secret there is no Google sign-in', () => {
    assert.equal(googleConfig({}), null);
    assert.equal(googleConfig({ GOOGLE_CLIENT_ID: 'a' }), null);
    assert.equal(googleConfig({ GOOGLE_CLIENT_ID: 'a', GOOGLE_CLIENT_SECRET: 'b' })?.base, 'http://127.0.0.1:3000');
  });
});

describe('starting', () => {
  test('sends the browser to Google with state, nonce and a PKCE challenge, and no secret', () => {
    const { attempt, url } = startSignIn(CONFIG, '/events', at);
    const u = new URL(url);
    const p = u.searchParams;
    assert.equal(u.origin + u.pathname, AUTHORIZE_URL);
    assert.equal(p.get('redirect_uri'), 'http://127.0.0.1:3000/auth/callback');
    assert.equal(p.get('scope'), 'openid email profile');
    assert.equal(p.get('state'), attempt.state);
    assert.equal(p.get('nonce'), attempt.nonce);
    assert.equal(p.get('code_challenge_method'), 'S256');
    assert.equal(p.get('code_challenge'), crypto.createHash('sha256').update(attempt.verifier).digest('base64url'));
    assert.ok(!url.includes(attempt.verifier));
    assert.ok(!url.includes(CONFIG.clientSecret));
  });
  test('every attempt is different', () => {
    const a = startSignIn(CONFIG, '/').attempt;
    const b = startSignIn(CONFIG, '/').attempt;
    for (const k of ['state', 'nonce', 'verifier']) assert.notEqual(a[k], b[k]);
  });
  test('only remembers paths on this site', () => {
    assert.equal(startSignIn(CONFIG, '/events?x=1').attempt.next, '/events?x=1');
    for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', '/sign-in', '/auth/google', '/auth/callback', null]) {
      assert.equal(startSignIn(CONFIG, bad).attempt.next, '/');
    }
  });
  test('the two routes are public, and never a place to return to', () => {
    for (const p of ['/auth/google', '/auth/callback']) {
      assert.equal(isPublicPath(p), true);
      assert.equal(safeNextPath(p), '/');
    }
    assert.equal(isPublicPath('/auth/other'), false);
  });
  test('the cookie round-trips, and expires after 10 minutes', () => {
    const { attempt } = startSignIn(CONFIG, '/events', at);
    const raw = encodeAttempt(attempt);
    assert.deepEqual(decodeAttempt(raw, at), attempt);
    assert.equal(decodeAttempt(raw, { now: new Date(NOW.getTime() + OAUTH_TTL_MS + 1) }), null);
    assert.equal(decodeAttempt(raw, { now: new Date(NOW.getTime() - 2 * 60_000) }), null);
  });
  test('a missing, broken or tampered cookie is no attempt', () => {
    const { attempt } = startSignIn(CONFIG, '/', at);
    for (const bad of [undefined, '', 'x', b64('text'), b64(null), b64({}), encodeAttempt({ ...attempt, state: 'short' }), 'a'.repeat(5000)]) {
      assert.equal(decodeAttempt(bad, at), null);
    }
    assert.equal(decodeAttempt(encodeAttempt({ ...attempt, next: '//evil.example' }), at).next, '/');
  });
});

describe('finishing', () => {
  test('a Stanford account signs in, and goes back where it came from', async () => {
    const { result, fetch, attempt } = await run();
    assert.deepEqual(result, { ok: true, identity: { email: 'sam.rivera@stanford.edu', name: 'Sam Rivera' }, next: '/events' });
    const sent = new URLSearchParams(fetch.calls[0].init.body);
    assert.equal(fetch.calls[0].url, TOKEN_URL);
    assert.equal(sent.get('code_verifier'), attempt.verifier);
    assert.equal(sent.get('redirect_uri'), 'http://127.0.0.1:3000/auth/callback');
  });

  test('an answer this browser did not ask for is never sent to Google', async () => {
    const { attempt } = startSignIn(CONFIG, '/', at);
    const fetch = fakeGoogle('unused');
    for (const [a, p] of [
      [null, answer(attempt)],
      [attempt, answer(attempt, { state: 'wrong' })],
      [attempt, new URLSearchParams({ code: 'code-1' })],
      [startSignIn(CONFIG, '/', at).attempt, answer(attempt)],
    ]) {
      assert.deepEqual(await finishSignIn(CONFIG, a, p, { fetch, ...at }), { ok: false, problem: 'expired' });
    }
    assert.equal(fetch.calls.length, 0);
  });

  test('cancelling at Google, or no code, is cancelled', async () => {
    const { attempt } = startSignIn(CONFIG, '/', at);
    const fetch = fakeGoogle('unused');
    for (const p of [answer(attempt, { error: 'access_denied' }), new URLSearchParams({ state: attempt.state })]) {
      assert.deepEqual(await finishSignIn(CONFIG, attempt, p, { fetch, ...at }), { ok: false, problem: 'cancelled' });
    }
    assert.equal(fetch.calls.length, 0);
  });

  const notStanford = {
    'a personal Gmail account': { email: 'sam@gmail.com', hd: undefined },
    'a personal Google account made with a Stanford address': { hd: undefined },
    'another company': { email: 'sam@other.example', hd: 'other.example' },
    'a Stanford hd with an outside address': { email: 'sam@other.example' },
    'an outside hd with a Stanford address': { hd: 'other.example' },
    'a lookalike hd': { hd: 'stanford.edu.evil.example' },
    'an unverified address': { email_verified: false },
    'email_verified as text': { email_verified: 'true' },
    'no address': { email: undefined },
    'a + address': { email: 'sam+1@stanford.edu' },
    'a lookalike domain': { email: 'sam@notstanford.edu' },
    'a subdomain': { email: 'sam@alumni.stanford.edu' },
  };
  for (const [what, over] of Object.entries(notStanford)) {
    test(`refuses ${what}`, async () => {
      assert.deepEqual((await run(over)).result, { ok: false, problem: 'not_stanford' });
    });
  }

  const badTokens = {
    'a token signed by someone else': { jwt: { signWith: otherKey.privateKey } },
    'an unknown key': { jwt: { header: { kid: 'k2' } } },
    'alg none': { token: (a) => `${b64({ alg: 'none', kid: 'k1' })}.${b64(claimsFor(a))}.` },
    'HS256 signed with the public key': {
      token: (a) => {
        const body = `${b64({ alg: 'HS256', kid: 'k1' })}.${b64(claimsFor(a))}`;
        const pem = key.publicKey.export({ type: 'spki', format: 'pem' });
        return `${body}.${crypto.createHmac('sha256', pem).update(body).digest('base64url')}`;
      },
    },
    'claims changed after signing': {
      token: (a) => {
        const [h, , s] = jwt(claimsFor(a)).split('.');
        return `${h}.${b64(claimsFor(a, { email: 'someone.else@stanford.edu' }))}.${s}`;
      },
    },
    'not a token': { token: () => 'abc' },
    'not JSON': { token: () => 'abc.def.ghi' },
    'a failed code exchange': { tokenStatus: 400 },
    'no keys': { keysStatus: 500 },
    'the wrong issuer': { claims: { iss: 'https://evil.example' } },
    'another app': { claims: { aud: 'client-2' } },
    'another app in a list': { claims: { aud: ['client-1', 'client-2'] } },
    'another app as azp': { claims: { azp: 'client-2' } },
    'an expired token': { claims: { exp: NOW.getTime() / 1000 - 61 } },
    'no expiry': { claims: { exp: undefined } },
    'a token from the future': { claims: { iat: NOW.getTime() / 1000 + 120 } },
    'another attempt (nonce)': { claims: { nonce: 'x'.repeat(43) } },
    'no nonce': { claims: { nonce: undefined } },
  };
  for (const [what, { claims, ...opts }] of Object.entries(badTokens)) {
    test(`refuses ${what}, and logs nothing private`, async () => {
      const { value, lines } = await quietly(() => run(claims, opts));
      assert.deepEqual(value.result, { ok: false, problem: 'unavailable' });
      assert.equal(lines.length, 1);
      assert.doesNotMatch(lines[0], /stanford\.edu|code-1|not-a-real-secret|eyJ/);
    });
  }

  test('a network failure is a friendly problem, not a crash', async () => {
    const { attempt } = startSignIn(CONFIG, '/', at);
    const { value } = await quietly(() =>
      finishSignIn(CONFIG, attempt, answer(attempt), { fetch: async () => { throw new Error('offline'); }, ...at }));
    assert.deepEqual(value, { ok: false, problem: 'unavailable' });
  });

  test('@gsb.stanford.edu works, names are tidied, and a missing name becomes the SUNet ID', () => {
    const c = { hd: 'stanford.edu', email_verified: true, email: 'Sam.Rivera@GSB.Stanford.edu' };
    assert.deepEqual(stanfordIdentity({ ...c, name: '  Sam   Rivera ' }), { email: 'sam.rivera@gsb.stanford.edu', name: 'Sam Rivera' });
    assert.equal(stanfordIdentity(c).name, 'sam.rivera');
  });

  test('messages: known codes only, plain, no exclamation marks', () => {
    for (const code of ['cancelled', 'expired', 'not_stanford', 'unavailable']) assert.doesNotMatch(googleMessage(code), /!/);
    for (const bad of ['nope', '__proto__', 'constructor', undefined, ['expired']]) assert.equal(googleMessage(bad), null);
  });
});

describe('the account', () => {
  let db;
  const sam = { email: 'sam.rivera@stanford.edu', name: 'Sam Rivera' };
  const STRONG = 'quartz-lantern-figure-ochre-71';
  beforeEach(async () => {
    db = wrapPglite(new PGlite());
    await migrate(db);
  });
  afterEach(() => db.close());
  const count = async () => (await db.query('select count(*)::int as n from users'))[0].n;

  test('a new student gets a student account with no password', async () => {
    const user = await accountForGoogle(db, sam);
    assert.deepEqual({ ...user, id: 0 }, { id: 0, email: 'sam.rivera@stanford.edu', name: 'Sam Rivera', role: 'student' });
    assert.equal(await hasPassword(db, user.id), false);
  });

  test('signing in again, or with the other Stanford address, is the same account', async () => {
    const first = await accountForGoogle(db, sam);
    assert.equal((await accountForGoogle(db, sam)).id, first.id);
    assert.equal((await accountForGoogle(db, { ...sam, email: 'sam.rivera@gsb.stanford.edu' })).id, first.id);
    assert.equal(await count(), 1);
  });

  test('a forgotten password: the existing account opens, with its role and name', async () => {
    const old = await insertUser(db, { email: sam.email, name: 'Samuel R', role: 'group_leader', passwordHash: await hashPassword(STRONG) });
    const user = await accountForGoogle(db, sam);
    assert.deepEqual(user, { id: old.id, email: sam.email, name: 'Samuel R', role: 'group_leader' });
  });

  test('the old password and sessions stop working, so a squatter loses the account', async () => {
    const old = await insertUser(db, { email: sam.email, name: 'Not Sam', role: 'student', passwordHash: await hashPassword(STRONG) });
    const squatter = await createSession(db, old.id);
    assert.equal((await signIn(db, { email: sam.email, password: STRONG })).ok, true);
    await accountForGoogle(db, sam);
    assert.equal(await findSessionUser(db, squatter.token), null);
    assert.equal((await signIn(db, { email: sam.email, password: STRONG })).ok, false);
    assert.equal(await hasPassword(db, old.id), false);
  });

  test('later sign-ins do not end sessions on other devices', async () => {
    const user = await accountForGoogle(db, sam);
    const phone = await createSession(db, user.id);
    await accountForGoogle(db, sam);
    assert.equal((await findSessionUser(db, phone.token))?.id, user.id);
  });

  test('other people are untouched', async () => {
    const other = await insertUser(db, { email: 'casey@stanford.edu', name: 'Casey', role: 'student', passwordHash: await hashPassword(STRONG) });
    const session = await createSession(db, other.id);
    await accountForGoogle(db, sam);
    assert.equal((await findSessionUser(db, session.token))?.id, other.id);
    assert.equal(await hasPassword(db, other.id), true);
  });

  test('two tabs at once make one account', async () => {
    const [a, b] = await Promise.all([accountForGoogle(db, sam), accountForGoogle(db, sam)]);
    assert.equal(a.id, b.id);
    assert.equal(await count(), 1);
  });

  test('a very long name is cut to what the site allows', async () => {
    const user = await accountForGoogle(db, { ...sam, name: 'x'.repeat(500) });
    assert.ok(user.name.length < 500);
    assert.equal((await findUserByEmail(db, sam.email)).name, user.name);
  });

  test('a session from the password days stops counting until they sign in with Google', async () => {
    const old = await insertUser(db, { email: sam.email, name: 'Sam', role: 'student', passwordHash: await hashPassword(STRONG) });
    const before = await createSession(db, old.id);
    assert.equal(await findSessionUser(db, before.token, { googleOnly: true }), null);
    assert.equal((await findSessionUser(db, before.token))?.id, old.id);
    await accountForGoogle(db, sam);
    const after = await createSession(db, old.id);
    assert.equal((await findSessionUser(db, after.token, { googleOnly: true }))?.id, old.id);
  });

  test('the test sign-in: seeded users only, and never in production', async () => {
    const env = { NODE_ENV: 'development' };
    const passwordHash = await hashPassword(STRONG);
    await insertUser(db, { email: 'test.student@stanford.edu', name: 'Test', role: 'student', passwordHash, seeded: true });
    await insertUser(db, { email: sam.email, name: 'Sam', role: 'student', passwordHash });
    const as = (email, e = env) => signInTestUser(db, { email, password: STRONG }, { env: e });
    assert.equal((await as('test.student@stanford.edu')).ok, true);
    assert.equal((await as(sam.email)).ok, false);
    assert.equal((await as('test.student@stanford.edu', { NODE_ENV: 'production', VERCEL: '1', VERCEL_ENV: 'production' })).ok, false);
    assert.equal((await signInTestUser(db, { email: 'test.student@stanford.edu', password: 'wrong' }, { env })).ok, false);
  });

  test('where the test sign-in exists', () => {
    for (const env of [{ NODE_ENV: 'development' }, { NODE_ENV: 'test' }, { NODE_ENV: 'production', VERCEL: '1', VERCEL_ENV: 'preview' }]) {
      assert.equal(testSignInAllowed(env), true);
    }
    for (const env of [{}, { NODE_ENV: 'production' }, { VERCEL: '1' }, { VERCEL: '1', NODE_ENV: 'development' },
      { NODE_ENV: 'development', VERCEL_ENV: 'production' }, { NODE_ENV: 'production', VERCEL: '1', VERCEL_ENV: 'production' }]) {
      assert.equal(testSignInAllowed(env), false);
    }
  });

  test('deleting an account needs a sign-in from the last 10 minutes', async () => {
    const user = await accountForGoogle(db, sam);
    const { token } = await createSession(db, user.id, at);
    const after = (ms) => ({ now: new Date(NOW.getTime() + ms) });
    // created_at is the database's clock, so set it to the pretend one.
    await db.query('update sessions set created_at = $1', [NOW]);
    assert.equal(await isRecentSession(db, token, after(0)), true);
    assert.equal(await isRecentSession(db, token, after(RECENT_SIGN_IN_MS - 1)), true);
    assert.equal(await isRecentSession(db, token, after(RECENT_SIGN_IN_MS + 1)), false);
    assert.equal(await isRecentSession(db, 'unknown', after(0)), false);
    assert.equal(await isRecentSession(db, undefined, after(0)), false);
  });
});
