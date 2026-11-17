// Password screening (lib/auth/screen.ts, lib/auth/strength.ts), ported from
// A10. The Pwned Passwords API is replaced by a fake fetch, so these never
// touch the network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { pwnedCount, screenPassword, PWNED_RANGE_URL } from '../../lib/auth/screen.ts';
import { rateStrength, MIN_SCORE } from '../../lib/auth/strength.ts';

const sha1 = (s) => crypto.createHash('sha1').update(s, 'utf8').digest('hex').toUpperCase();

// Passes zxcvbn (score 4) and isn't in the real breach list.
const STRONG = 'quartz-lantern-figure-ochre-71';

// A fake fetch that records each request and answers with the given range
// body (or status), the way api.pwnedpasswords.com does.
function fakeFetch({ body = '', status = 200, fail } = {}) {
  const calls = [];
  const fn = async (url, init = {}) => {
    calls.push({ url, init });
    if (fail) throw fail;
    return new Response(body, { status });
  };
  fn.calls = calls;
  return fn;
}

// A range response with padding entries, CRLF line endings, and (optionally)
// the given password's own suffix.
function rangeBody(password, count) {
  const lines = ['0018A45C4D1DEF81644B54AB7F969B88D65:1', '00D4F6E8FA6EECAD2A3AA415EEC418D38EC:0'];
  if (count !== undefined) lines.push(`${sha1(password).slice(5)}:${count}`);
  lines.push('FFFFF0000000000000000000000000000AB:0');
  return lines.join('\r\n');
}

test('weak passwords score below the minimum', () => {
  for (const pw of ['password', 'password1', 'qwertyuiop', 'iloveyou2024', 'aaaaaaaaaaaa']) {
    assert.ok(rateStrength(pw).score < MIN_SCORE, pw);
  }
  assert.ok(rateStrength(STRONG).score >= MIN_SCORE);
});

test('the email and name count against the password', () => {
  const pw = 'sam.rivera.stanford';
  assert.ok(rateStrength(pw, ['sam.rivera.stanford']).score < rateStrength(pw).score);
});

test('only the first 72 characters are rated, so long passwords stay fast', () => {
  const start = performance.now();
  const r = rateStrength('x'.repeat(256));
  assert.ok(performance.now() - start < 1000);
  assert.equal(r.score, rateStrength('x'.repeat(72)).score);
});

test('a weak password is rejected with feedback and never sent to the API', async () => {
  const fetch = fakeFetch();
  const r = await screenPassword('password1', { fetch });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'weak');
  assert.ok(r.score < MIN_SCORE);
  assert.equal(typeof r.warning, 'string');
  assert.ok(Array.isArray(r.suggestions));
  assert.equal(fetch.calls.length, 0);
});

test('a leaked password is rejected with its breach count', async () => {
  const fetch = fakeFetch({ body: rangeBody(STRONG, 42) });
  const r = await screenPassword(STRONG, { fetch });
  assert.deepEqual(r, { ok: false, reason: 'pwned', count: 42 });
});

test('a strong password that is not in the list is accepted', async () => {
  const fetch = fakeFetch({ body: rangeBody(STRONG) });
  const r = await screenPassword(STRONG, { fetch });
  assert.equal(r.ok, true);
  assert.ok(r.score >= MIN_SCORE);
});

test('only the 5-character hash prefix leaves the server', async () => {
  const fetch = fakeFetch({ body: rangeBody(STRONG) });
  await pwnedCount(STRONG, { fetch });
  assert.equal(fetch.calls.length, 1);
  const [{ url, init }] = fetch.calls;
  const hash = sha1(STRONG);
  assert.equal(url, PWNED_RANGE_URL + hash.slice(0, 5));
  assert.equal(init.body, undefined);
  assert.equal(init.method ?? 'GET', 'GET');
  assert.equal(init.headers['Add-Padding'], 'true');
  // Nothing sent contains the password, the rest of the hash, or the full hash.
  const sent = JSON.stringify({ url, headers: init.headers });
  for (const secret of [STRONG, hash, hash.slice(5), hash.toLowerCase(), hash.slice(5).toLowerCase()]) {
    assert.ok(!sent.includes(secret), `request contains ${secret}`);
  }
});

test('the known hash of "password" is matched', async () => {
  // SHA-1("password") = 5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8
  const fetch = fakeFetch({ body: '1E4C9B93F3F0682250B6CF8331B7EE68FD8:10434004\r\n' });
  assert.equal(await pwnedCount('password', { fetch }), 10434004);
  assert.equal(fetch.calls[0].url, PWNED_RANGE_URL + '5BAA6');
});

test('a padding entry with count 0 is not a match', async () => {
  const fetch = fakeFetch({ body: rangeBody(STRONG, 0) });
  assert.equal(await pwnedCount(STRONG, { fetch }), 0);
  assert.equal((await screenPassword(STRONG, { fetch })).ok, true);
});

test('suffixes are compared whole, not by prefix', async () => {
  const suffix = sha1(STRONG).slice(5);
  const fetch = fakeFetch({ body: `${suffix.slice(0, -1)}:9\r\n${suffix}0:9` });
  assert.equal(await pwnedCount(STRONG, { fetch }), 0);
});

test('non-ASCII passwords are hashed as UTF-8', async () => {
  const pw = 'pässwörd-ünïcode-🦊-river';
  const fetch = fakeFetch({ body: rangeBody(pw, 3) });
  assert.equal(await pwnedCount(pw, { fetch }), 3);
  assert.equal(fetch.calls[0].url, PWNED_RANGE_URL + sha1(pw).slice(0, 5));
});

test('an API error or network failure rejects as unavailable', async (t) => {
  t.mock.method(console, 'error', () => {});
  for (const fetch of [fakeFetch({ status: 503 }), fakeFetch({ fail: new TypeError('fetch failed') })]) {
    assert.deepEqual(await screenPassword(STRONG, { fetch }), { ok: false, reason: 'unavailable' });
  }
  await assert.rejects(pwnedCount(STRONG, { fetch: fakeFetch({ status: 429 }) }), /429/);
});
