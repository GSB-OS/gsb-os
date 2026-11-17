// Per-student encryption (lib/crypto) and how the users table uses it.
// PGlite in memory; keys come from process.env, set and restored per test.
import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

import { assertTlsUrl, wrapPglite } from '../../lib/db/db.ts';
import { migrate } from '../../lib/db/migrate.ts';
import { seal, open } from '../../lib/crypto/cipher.ts';
import { getKeys, KeyConfigError } from '../../lib/crypto/keys.ts';
import { DecryptError, emailIndex, getUserCipher, getUserCiphers, newUserKey } from '../../lib/crypto/index.ts';
import { encryptExistingUsers, insertUser, findUserByEmail } from '../../lib/db/users.ts';
import { getContactEmails, getUserNames } from '../../lib/db/directory.ts';

const KEY_VARS = ['ENCRYPTION_MASTER_KEY', 'ENCRYPTION_MASTER_KEY_PREVIOUS', 'EMAIL_INDEX_KEY', 'VERCEL', 'NODE_ENV'];
const key = () => crypto.randomBytes(32).toString('base64');

let saved;
beforeEach(() => {
  saved = Object.fromEntries(KEY_VARS.map((k) => [k, process.env[k]]));
  for (const k of KEY_VARS) delete process.env[k];
});
afterEach(() => {
  for (const k of KEY_VARS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe('cipher', () => {
  const k = crypto.randomBytes(32);

  test('round-trips, and the same text encrypts differently each time', () => {
    const a = seal(k, 'Sam Rivera', 'ctx');
    assert.match(a, /^v1\.[\w-]+\.[\w-]+$/);
    assert.notEqual(a, seal(k, 'Sam Rivera', 'ctx'));
    assert.equal(open(k, a, 'ctx'), 'Sam Rivera');
  });

  test('a different key, context or a changed byte fails', () => {
    const a = seal(k, 'Sam Rivera', 'ctx');
    assert.throws(() => open(crypto.randomBytes(32), a, 'ctx'), DecryptError);
    assert.throws(() => open(k, a, 'other'), DecryptError);
    const [v, iv, body] = a.split('.');
    const flipped = Buffer.from(body, 'base64url');
    flipped[0] ^= 1;
    assert.throws(() => open(k, `${v}.${iv}.${flipped.toString('base64url')}`, 'ctx'), DecryptError);
    assert.throws(() => open(k, 'not a sealed value', 'ctx'), DecryptError);
  });
});

describe('keys', () => {
  test('local development uses the fixed dev keys', () => {
    assert.equal(getKeys().dev, true);
  });

  test('on Vercel or in production, missing keys stop the app', () => {
    process.env.VERCEL = '1';
    assert.throws(() => getKeys(), KeyConfigError);
    delete process.env.VERCEL;
    process.env.NODE_ENV = 'production';
    assert.throws(() => getKeys(), KeyConfigError);
  });

  test('keys must be 32 bytes, and both must be set', () => {
    process.env.ENCRYPTION_MASTER_KEY = key();
    assert.throws(() => getKeys(), /both/);
    process.env.EMAIL_INDEX_KEY = Buffer.alloc(16).toString('base64');
    assert.throws(() => getKeys(), /32 random bytes/);
    process.env.EMAIL_INDEX_KEY = key();
    assert.equal(getKeys().dev, false);
  });

  test('the email hash depends on the key', () => {
    const dev = emailIndex('sam@stanford.edu');
    assert.equal(emailIndex('sam@stanford.edu'), dev);
    process.env.ENCRYPTION_MASTER_KEY = key();
    process.env.EMAIL_INDEX_KEY = key();
    assert.notEqual(emailIndex('sam@stanford.edu'), dev);
  });
});

describe('per-student keys', () => {
  test("a value is tied to its student and field", () => {
    const a = newUserKey(1).cipher;
    const b = newUserKey(2).cipher;
    const stored = a.encrypt('rides.notes', 'Terminal 2');
    assert.equal(a.decrypt('rides.notes', stored), 'Terminal 2');
    assert.throws(() => a.decrypt('rides.pickup', stored), DecryptError);
    assert.throws(() => b.decrypt('rides.notes', stored), DecryptError);
  });

  describe('with a database', () => {
    let db;
    beforeEach(async () => {
      db = wrapPglite(new PGlite());
      await migrate(db);
    });
    afterEach(() => db.close());

    const add = (email, name) => insertUser(db, { email, name, role: 'student', passwordHash: null });

    test('modules can encrypt for a student and read it back; a wrapped key can\'t be moved to another row', async () => {
      const sam = await add('sam@stanford.edu', 'Sam Rivera');
      const jo = await add('jo@stanford.edu', 'Jo Park');
      const stored = (await getUserCipher(db, sam.id)).encrypt('listings.description', 'Desk lamp');
      const ciphers = await getUserCiphers(db, [sam.id, jo.id, 999]);
      assert.deepEqual([...ciphers.keys()].sort(), [sam.id, jo.id].sort());
      assert.equal(ciphers.get(sam.id).decrypt('listings.description', stored), 'Desk lamp');

      await db.query('update users set data_key = (select data_key from users where id = $1) where id = $2', [sam.id, jo.id]);
      await assert.rejects(getUserCipher(db, jo.id), DecryptError);
    });

    test('deleting the account destroys the key, so its data can never be read', async () => {
      const sam = await add('sam@stanford.edu', 'Sam Rivera');
      await db.query('delete from users where id = $1', [sam.id]);
      assert.equal(await getUserCipher(db, sam.id), null);
      assert.equal(await findUserByEmail(db, 'sam@stanford.edu'), null);
    });

    test('directory returns decrypted names and contact emails', async () => {
      const sam = await add('sam@stanford.edu', 'Sam Rivera');
      assert.equal((await getUserNames(db, [sam.id, 999])).get(sam.id), 'Sam Rivera');
      assert.deepEqual([...(await getContactEmails(db, [sam.id]))], [[sam.id, 'sam@stanford.edu']]);
    });

    test('rotating the master key: old keys still read, db:migrate re-encrypts them, then the old key can go', async () => {
      const oldKey = key();
      const indexKey = key();
      process.env.ENCRYPTION_MASTER_KEY = oldKey;
      process.env.EMAIL_INDEX_KEY = indexKey;
      const sam = await add('sam@stanford.edu', 'Sam Rivera');

      process.env.ENCRYPTION_MASTER_KEY = key();
      await assert.rejects(findUserByEmail(db, 'sam@stanford.edu'), DecryptError);
      process.env.ENCRYPTION_MASTER_KEY_PREVIOUS = oldKey;
      assert.equal((await findUserByEmail(db, 'sam@stanford.edu')).name, 'Sam Rivera');

      assert.deepEqual(await encryptExistingUsers(db), { encrypted: 0, rewrapped: 1 });
      delete process.env.ENCRYPTION_MASTER_KEY_PREVIOUS;
      assert.equal((await findUserByEmail(db, 'sam@stanford.edu')).id, sam.id);
      assert.deepEqual(await encryptExistingUsers(db), { encrypted: 0, rewrapped: 0 });
    });
  });
});

describe('DATABASE_URL must use TLS', () => {
  test('remote databases need sslmode=require or verify-full; this machine is exempt', () => {
    assert.doesNotThrow(() => assertTlsUrl('postgresql://u@ep-x.us-east-2.aws.neon.tech/db?sslmode=require&channel_binding=require'));
    assert.doesNotThrow(() => assertTlsUrl('postgresql://u@db.example.com/db?sslmode=verify-full'));
    assert.doesNotThrow(() => assertTlsUrl('postgresql://u@localhost:5432/db'));
    assert.doesNotThrow(() => assertTlsUrl('postgresql://u@127.0.0.1/db'));
    assert.throws(() => assertTlsUrl('postgresql://u@ep-x.neon.tech/db'), /sslmode=require/);
    assert.throws(() => assertTlsUrl('postgresql://u@ep-x.neon.tech/db?sslmode=prefer'), /sslmode=require/);
    assert.throws(() => assertTlsUrl('not a url'), /valid/);
  });
});
