// Password hashing (lib/auth/password.ts), email rules (lib/auth/email.ts) and
// the ?next= check on the sign-in page (lib/auth/cookie.ts).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import crypto from 'node:crypto';

import { hashPassword, verifyPassword, dummyHash } from '../../lib/auth/password.ts';
import { canonicalEmail, isStanfordEmail, localPartProblem, normalizeEmail } from '../../lib/auth/email.ts';
import { safeNextPath, isPublicPath } from '../../lib/auth/cookie.ts';

describe('password hashing', () => {
  const pw = 'quartz-lantern-figure-ochre-71';

  test('stores an argon2id hash, never the password', async () => {
    const hash = await hashPassword(pw);
    assert.match(hash, /^\$argon2id\$m=19456,t=2,p=1\$[^$]+\$[^$]+$/);
    assert.ok(!hash.includes(pw));
  });

  test('verifies the right password and rejects others', async () => {
    const hash = await hashPassword(pw);
    assert.equal(await verifyPassword(pw, hash), true);
    assert.equal(await verifyPassword(`${pw} `, hash), false);
    assert.equal(await verifyPassword('', hash), false);
  });

  test('hashes made by the old argon2Sync code still verify', async () => {
    const salt = crypto.randomBytes(16);
    const tag = crypto.argon2Sync('argon2id', { message: pw, nonce: salt, memory: 19456, passes: 2, parallelism: 1, tagLength: 32 });
    const old = `$argon2id$m=19456,t=2,p=1$${salt.toString('base64')}$${tag.toString('base64')}`;
    assert.equal(await verifyPassword(pw, old), true);
    assert.equal(await verifyPassword(`${pw}x`, old), false);
  });

  test("hashing doesn't block the event loop", async () => {
    let ticks = 0;
    const timer = setInterval(() => ticks++, 1);
    await Promise.all([hashPassword(pw), hashPassword(pw), hashPassword(pw)]);
    clearInterval(timer);
    assert.ok(ticks > 0, 'timers ran while hashing');
  });

  test('salts each hash, so the same password hashes differently', async () => {
    const [a, b] = [await hashPassword(pw), await hashPassword(pw)];
    assert.notEqual(a, b);
    assert.ok((await verifyPassword(pw, a)) && (await verifyPassword(pw, b)));
  });

  test('a missing or malformed stored hash never verifies', async () => {
    for (const stored of [null, undefined, '', 'plaintext', '$argon2i$m=1,t=1,p=1$aa$bb', '$2b$10$bcrypthash']) {
      assert.equal(await verifyPassword(pw, stored), false, String(stored));
    }
  });

  test('the dummy hash is a real hash that no ordinary password matches', async () => {
    assert.match(await dummyHash(), /^\$argon2id\$/);
    assert.equal(await dummyHash(), await dummyHash());
    assert.equal(await verifyPassword('dummy-password', await dummyHash()), false);
  });

  test('non-ASCII passwords work', async () => {
    const p = 'pässwörd-ünïcode-river';
    assert.equal(await verifyPassword(p, await hashPassword(p)), true);
  });
});

describe('Stanford email', () => {
  test('accepts @stanford.edu and @gsb.stanford.edu, in any case and with spaces around', () => {
    for (const e of ['sam@stanford.edu', 'sam.rivera@gsb.stanford.edu', '  Sam@Stanford.EDU ', 'a+b@stanford.edu']) {
      assert.equal(isStanfordEmail(e), true, e);
    }
  });

  test('rejects everything else', () => {
    for (const e of [
      '', 'sam', 'sam@', '@stanford.edu', 'sam@gmail.com', 'sam@stanford.edu.evil.com', 'sam@notstanford.edu',
      'sam@evilstanford.edu', 'sam@cs.stanford.edu', 'sam@alumni.stanford.edu', 'sam@stanford.edu@gmail.com',
      'sam rivera@stanford.edu',
    ]) {
      assert.equal(isStanfordEmail(e), false, JSON.stringify(e));
    }
  });

  test('normalizes to trimmed lowercase', () => {
    assert.equal(normalizeEmail('  Sam.Rivera@GSB.Stanford.edu '), 'sam.rivera@gsb.stanford.edu');
  });

  test('the canonical form writes @gsb.stanford.edu as @stanford.edu', () => {
    assert.equal(canonicalEmail('  Sam.Rivera@GSB.Stanford.edu '), 'sam.rivera@stanford.edu');
    assert.equal(canonicalEmail('sam.rivera@stanford.edu'), 'sam.rivera@stanford.edu');
    // Only the whole domain, never a lookalike.
    assert.equal(canonicalEmail('sam@notgsb.stanford.edu'), 'sam@notgsb.stanford.edu');
  });

  test('a + tag or other symbols before the @ are refused', () => {
    for (const e of ['sam+1@stanford.edu', 'sam+@gsb.stanford.edu', '+sam@stanford.edu']) {
      assert.equal(localPartProblem(e), 'plus', e);
    }
    for (const e of ['sam?cc=x@stanford.edu', 'sam&x@stanford.edu', 'sam%40@stanford.edu', 'sam=1@stanford.edu', "o'neil@stanford.edu"]) {
      assert.equal(localPartProblem(e), 'characters', e);
    }
    for (const e of ['sam@stanford.edu', 'Sam.Rivera@stanford.edu', 'sam_r-2@gsb.stanford.edu']) {
      assert.equal(localPartProblem(e), null, e);
    }
  });
});

describe('after sign-in, ?next=', () => {
  test('keeps paths on this site', () => {
    for (const p of ['/', '/events', '/events?view=week', '/academics/stramgt-209#reviews']) {
      assert.equal(safeNextPath(p), p);
    }
  });

  test('sends anything else Home', () => {
    for (const p of [
      undefined, null, '', 'events', 'https://evil.com', '//evil.com', '/\\evil.com', '/a\\b', '/a\nb', '/a\tb',
      'javascript:alert(1)', ['/events'], '/sign-in', '/sign-up?x=1', `/${'a'.repeat(3000)}`,
    ]) {
      assert.equal(safeNextPath(p), '/', JSON.stringify(p));
    }
  });

  test('sign-in, sign-up and the about page are open without a session, module pages are not', () => {
    assert.equal(isPublicPath('/sign-in'), true);
    assert.equal(isPublicPath('/sign-up'), true);
    assert.equal(isPublicPath('/about'), true);
    for (const p of ['/', '/events', '/sign-in/extra', '/sign-inx', '/academics', '/about/x', '/aboutx']) assert.equal(isPublicPath(p), false, p);
  });
});
