// Field encryption (lib/rideshare/crypto.ts): round trips, per-student keys,
// tamper detection, key rotation and the production guard.
import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

import { decrypt, encrypt, needsReencrypt, setMasterKeysForTests } from '../../lib/rideshare/crypto.ts';
import { encryptRs1 } from './helpers.js';

const key = () => crypto.randomBytes(32).toString('hex');

afterEach(() => setMasterKeysForTests(null));

describe('encrypt and decrypt', () => {
  test('round trip; null stays null; the same text encrypts differently each time', () => {
    setMasterKeysForTests(key());
    const a = encrypt('Two suitcases', 'notes', 1, 7);
    assert.match(a, /^rs2\.[0-9a-f]{8}\.[\w-]+$/);
    assert.notEqual(a, encrypt('Two suitcases', 'notes', 1, 7));
    assert.equal(decrypt(a, 'notes', 1, 7), 'Two suitcases');
    assert.equal(encrypt(null, 'notes', 1, 7), null);
    assert.equal(decrypt(null, 'notes', 1, 7), null);
    assert.equal(decrypt(encrypt('', 'notes', 1, 7), 'notes', 1, 7), '');
    assert.equal(decrypt(encrypt('Café ☕ 東京', 'notes', 1, 7), 'notes', 1, 7), 'Café ☕ 東京');
  });

  test("another student's key, another field, or a changed byte all fail", () => {
    setMasterKeysForTests(key());
    const a = encrypt('UA123', 'flight', 1, 7);
    assert.throws(() => decrypt(a, 'flight', 2, 7), /failed authentication/);
    assert.throws(() => decrypt(a, 'notes', 1, 7), /failed authentication/);
    const [p, id, body] = a.split('.');
    const flipped = Buffer.from(body, 'base64url');
    flipped[flipped.length - 1] ^= 1;
    assert.throws(() => decrypt(`${p}.${id}.${flipped.toString('base64url')}`, 'flight', 1, 7), /failed authentication/);
    assert.throws(() => decrypt('plain text', 'flight', 1, 7), /Not a Rideshare ciphertext/);
  });

  test('rotation: the previous key still decrypts, and its values are flagged for re-encryption', () => {
    const oldKey = key();
    setMasterKeysForTests(oldKey);
    const a = encrypt('SFO', 'destination', 3, 7);
    assert.equal(needsReencrypt(a), false);
    setMasterKeysForTests(key(), [oldKey]);
    assert.equal(decrypt(a, 'destination', 3, 7), 'SFO');
    assert.equal(needsReencrypt(a), true);
    setMasterKeysForTests(key());
    assert.throws(() => decrypt(a, 'destination', 3, 7), /No key with id/);
  });

  test('RS-08: a value is bound to its ride, so it fails on another of the same owner\'s rides', () => {
    setMasterKeysForTests(key());
    const a = encrypt('Meet at the Knight lobby', 'notes', 1, 7);
    assert.equal(decrypt(a, 'notes', 1, 7), 'Meet at the Knight lobby');
    assert.throws(() => decrypt(a, 'notes', 1, 8), /failed authentication/);
    assert.throws(() => encrypt('x', 'notes', 1, undefined), /ride id is needed/);
  });

  test('RS-08: legacy rs1 values still decrypt on any ride, and are flagged for re-encryption', () => {
    const k = key();
    setMasterKeysForTests(k);
    const old = encryptRs1('Two suitcases', 'notes', 1, k);
    assert.equal(decrypt(old, 'notes', 1, 7), 'Two suitcases');
    assert.equal(needsReencrypt(old), true);
    assert.throws(() => decrypt(old, 'notes', 2, 7), /failed authentication/);
    assert.throws(() => decrypt(old, 'fare', 1, 7), /failed authentication/);
    assert.equal(needsReencrypt(encrypt('Two suitcases', 'notes', 1, 7)), false);
  });

  test('a malformed key is refused with how to make one', () => {
    assert.throws(() => setMasterKeysForTests('too-short'), /openssl rand -hex 32/);
  });
});

test('production refuses to run without RIDESHARE_ENCRYPTION_KEY', async () => {
  const env = { ...process.env, NODE_ENV: 'production' };
  delete env.RIDESHARE_ENCRYPTION_KEY;
  const { execFileSync } = await import('node:child_process');
  const script = "import('./lib/rideshare/crypto.ts').then((c) => c.encrypt('x', 'notes', 1, 1)).then(() => process.exit(0), (e) => { console.log(e.message); process.exit(3); })";
  let out = '';
  try {
    execFileSync(process.execPath, ['-e', script], { env, encoding: 'utf8' });
  } catch (e) {
    assert.equal(e.status, 3);
    out = e.stdout;
  }
  assert.match(out, /RIDESHARE_ENCRYPTION_KEY is not set/);
});

test('RS-01: with a previous key set, a missing current key is an error, never the dev key', async () => {
  const env = { ...process.env, RIDESHARE_ENCRYPTION_KEY_PREVIOUS: key() };
  delete env.RIDESHARE_ENCRYPTION_KEY;
  delete env.NODE_ENV;
  const { execFileSync } = await import('node:child_process');
  const script = "import('./lib/rideshare/crypto.ts').then((c) => c.encrypt('x', 'notes', 1, 1)).then(() => process.exit(0), (e) => { console.log(e.message); process.exit(3); })";
  let out = '';
  try {
    execFileSync(process.execPath, ['-e', script], { env, encoding: 'utf8' });
  } catch (e) {
    assert.equal(e.status, 3);
    out = e.stdout;
  }
  assert.match(out, /RIDESHARE_ENCRYPTION_KEY_PREVIOUS is set but RIDESHARE_ENCRYPTION_KEY is not/);
});

describe('the local dev key is only for a local database', () => {
  // Each case runs in a fresh process in an empty folder, so the dev key file
  // (in .data/ under the working directory) is created there, never in the repo.
  async function run(env) {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const { spawnSync } = await import('node:child_process');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rideshare-devkey-'));
    const mod = new URL('../../lib/rideshare/crypto.ts', import.meta.url).href;
    const script = `const c = await import(${JSON.stringify(mod)});
      try { c.encrypt('x', 'notes', 1, 1); } catch (e) { console.log(e.message); process.exit(3); }`;
    const base = { ...process.env };
    for (const k of ['RIDESHARE_ENCRYPTION_KEY', 'RIDESHARE_ENCRYPTION_KEY_PREVIOUS', 'NODE_ENV', 'DATABASE_URL']) delete base[k];
    try {
      const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], { env: { ...base, ...env }, cwd: dir, encoding: 'utf8' });
      return { status: r.status, out: `${r.stdout}${r.stderr}`, keyFile: fs.existsSync(path.join(dir, '.data', 'rideshare-dev-encryption-key')) };
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  test('no DATABASE_URL (PGlite) or a local one: the dev key, with a warning in the log', async () => {
    for (const env of [{}, { DATABASE_URL: 'postgres://me@127.0.0.1:5432/gsbos' }, { DATABASE_URL: 'postgres://me@localhost/gsbos' }]) {
      const r = await run(env);
      assert.equal(r.status, 0, JSON.stringify(env) + r.out);
      assert.equal(r.keyFile, true);
      assert.match(r.out, /using the local dev key/);
    }
  });

  test('a shared database without the key is an error, and no dev key is made', async () => {
    const r = await run({ DATABASE_URL: 'postgres://me@ep-example-123.us-west-2.aws.neon.tech/neondb' });
    assert.notEqual(r.status, 0);
    assert.match(r.out, /points at ep-example-123\.us-west-2\.aws\.neon\.tech, not this machine/);
    assert.equal(r.keyFile, false);
  });
});
