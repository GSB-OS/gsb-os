// Shared setup for the Rideshare database tests: a fresh, migrated PGlite in
// memory with the seeded users, and a fixed test encryption key. Never
// touches .data/ or a DATABASE_URL database.
import crypto from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

import { wrapPglite } from '../../lib/db/db.ts';
import { migrate } from '../../lib/db/migrate.ts';
import { seedUsersAndGroups } from '../../lib/db/seed.ts';
import { seedUserIds } from '../../lib/rideshare/foundation.ts';
import { setMasterKeysForTests } from '../../lib/rideshare/crypto.ts';

export const NOW = new Date('2026-11-09T20:00:00Z'); // Mon, Nov 9 · 12:00 pm Pacific
export const HOUR = 60 * 60 * 1000;

/** A random master key per test run, so no key is ever written in the repo. */
export const TEST_KEY = crypto.randomBytes(32).toString('hex');

const open = [];

/** Closes every database setup() opened. Each test file runs it after each test. */
export async function closeAll() {
  await Promise.all(open.splice(0).map((db) => db.close()));
}

export async function setup() {
  setMasterKeysForTests(TEST_KEY);
  const db = wrapPglite(new PGlite());
  open.push(db);
  await migrate(db);
  await seedUsersAndGroups(db);
  const ids = await seedUserIds(db);
  const roles = Object.fromEntries((await db.query('select id, role from users')).map((u) => [u.id, u.role]));
  /** A viewer as currentUser() would return it, by seed key. */
  const as = (key) => ({ id: ids[key], role: roles[ids[key]] });
  return { db, ids, as };
}

/** A valid post-a-ride form, as strings from FormData: SFO on Wed, Nov 11 at 7:00 am Pacific. */
export const form = (o = {}) => ({
  destination: 'SFO',
  originArea: 'GSB campus',
  departAt: '2026-11-11T07:00',
  flexMinutes: '',
  maxPeople: '4',
  transport: 'rideshare',
  estTotalFare: '80',
  notes: 'Booking an Uber XL.',
  airport: 'SFO',
  direction: 'to_airport',
  ...o,
});

/**
 * Writes a value in the legacy "rs1." format (before audit RS-08: associated
 * data has the field and owner but no ride), independently of crypto.ts, so
 * tests can check that old stored values still read and get upgraded.
 */
export function encryptRs1(value, field, ownerId, masterHex = TEST_KEY) {
  const master = Buffer.from(masterHex, 'hex');
  const keyId = crypto.createHash('sha256').update(master).digest('hex').slice(0, 8);
  const userKey = Buffer.from(crypto.hkdfSync('sha256', master, 'gsb-os/rideshare/v1', `user:${ownerId}`, 32));
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', userKey, iv);
  cipher.setAAD(Buffer.from(`rs1|${field}|user:${ownerId}`));
  const body = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return `rs1.${keyId}.${Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url')}`;
}

/** Posts a ride and returns its id, failing the test if it wasn't created. */
export async function post(ctx, key, o = {}, { postAnyway = true, now = NOW } = {}) {
  const { createRide } = await import('../../lib/rideshare/store.ts');
  const r = await createRide(ctx.db, ctx.as(key), form(o), { now, postAnyway });
  if (!r.ok) throw new Error(`createRide failed: ${JSON.stringify(r)}`);
  return r.id;
}
