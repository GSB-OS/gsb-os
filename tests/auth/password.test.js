// Password hashing (lib/auth/password.ts), email rules (lib/auth/email.ts) and
// the ?next= check on the sign-in page (lib/auth/cookie.ts).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { hashPassword, verifyPassword, dummyHash } from '../../lib/auth/password.ts';
import { isStanfordEmail, normalizeEmail } from '../../lib/auth/email.ts';
import { safeNextPath, isPublicPath } from '../../lib/auth/cookie.ts';

describe('password hashing', () => {
  const pw = 'quartz-lantern-figure-ochre-71';

  test('stores an argon2id hash, never the password', () => {
    const hash = hashPassword(pw);
    assert.match(hash, /^\$argon2id\$m=19456,t=2,p=1\$[^$]+\$[^$]+$/);
    assert.ok(!hash.includes(pw));
  });

  test('verifies the right password and rejects others', () => {
    const hash = hashPassword(pw);
    assert.equal(verifyPassword(pw, hash), true);
    assert.equal(verifyPassword(`${pw} `, hash), false);
    assert.equal(verifyPassword('', hash), false);
  });

  test('salts each hash, so the same password hashes differently', () => {
    const [a, b] = [hashPassword(pw), hashPassword(pw)];
    assert.notEqual(a, b);
    assert.ok(verifyPassword(pw, a) && verifyPassword(pw, b));
  });

  test('a missing or malformed stored hash never verifies', () => {
    for (const stored of [null, undefined, '', 'plaintext', '$argon2i$m=1,t=1,p=1$aa$bb', '$2b$10$bcrypthash']) {
      assert.equal(verifyPassword(pw, stored), false, String(stored));
    }
  });

  test('the dummy hash is a real hash that no ordinary password matches', () => {
    assert.match(dummyHash(), /^\$argon2id\$/);
    assert.equal(dummyHash(), dummyHash());
    assert.equal(verifyPassword('dummy-password', dummyHash()), false);
  });

  test('non-ASCII passwords work', () => {
    const p = 'pässwörd-ünïcode-river';
    assert.equal(verifyPassword(p, hashPassword(p)), true);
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

  test('only sign-in and sign-up are open without a session', () => {
    assert.equal(isPublicPath('/sign-in'), true);
    assert.equal(isPublicPath('/sign-up'), true);
    for (const p of ['/', '/events', '/sign-in/extra', '/sign-inx', '/academics']) assert.equal(isPublicPath(p), false, p);
  });
});
