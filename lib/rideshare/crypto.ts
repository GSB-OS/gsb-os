// Field encryption for Rideshare (checkpoint 2, ENCRYPTION.md; security audit
// SA-12). Everything a student types into Rideshare is encrypted here before
// it reaches the database, and decrypted only for the people allowed to see it.
//
// - AES-256-GCM, a fresh 12-byte IV per value.
// - One key per student: HKDF-SHA256 of the master key with the student's id,
//   so a value can only be decrypted with its owner's key. Ride fields use the
//   organizer's key; a flight uses the rider's own key.
// - Each value is bound to its field, its owner and its ride (GCM associated
//   data), so a ciphertext copied into another column, another student's row
//   or another of the same student's rides fails to decrypt instead of
//   showing the wrong data (audit RS-08). A flight lives on its rider's
//   trip_members row, so it's bound to that rider and that ride.
//
// The master key is RIDESHARE_ENCRYPTION_KEY (64 hex characters, from
// `openssl rand -hex 32`), different in each environment and never in git.
// To rotate it, move the current value to RIDESHARE_ENCRYPTION_KEY_PREVIOUS,
// set a new RIDESHARE_ENCRYPTION_KEY and run `npm run rideshare:reencrypt`;
// values written under the old key keep working until they're re-encrypted.
//
// The local dev key: with no key set, outside production, and only when the
// database is your own local one (PGlite in .data/, or a DATABASE_URL on this
// machine), a random key is created once in .data/ (gitignored) and the
// server log says so. Any other case without the variable is an error the
// first time Rideshare encrypts or decrypts, so Rideshare pages that read or
// write rides show "We couldn't load…" until it's set; the rest of the site
// is unaffected. There is never a silent fallback to the dev key for a shared
// or deployed database.
//
// Stored format: "rs2.<key id>.<base64url of iv | tag | ciphertext>". The key
// id is a short hash of the master key, so decrypt knows which key to use.
// "rs1." values (written before RS-08 was fixed) have the same layout but
// their associated data has no ride id. They still decrypt, needsReencrypt()
// flags them, and `npm run rideshare:reencrypt` rewrites them as rs2.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type Field = 'destination' | 'origin_area' | 'notes' | 'fare' | 'flight';

const PREFIX = 'rs2';
/** Pre-RS-08 values: read, never written. */
const LEGACY_PREFIX = 'rs1';
const HKDF_SALT = 'gsb-os/rideshare/v1';
const DEV_KEY_FILE = path.join(process.cwd(), '.data', 'rideshare-dev-encryption-key');

export class MissingKeyError extends Error {}
export class DecryptError extends Error {}

type MasterKey = { id: string; key: Buffer };

let override: { current: MasterKey; previous: MasterKey[] } | null = null;
let cached: { current: MasterKey; previous: MasterKey[] } | null = null;

function toMasterKey(hex: string, name: string): MasterKey {
  const trimmed = hex.trim();
  if (!/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    throw new MissingKeyError(`${name} must be 64 hex characters (32 bytes). Generate one with: openssl rand -hex 32`);
  }
  const key = Buffer.from(trimmed, 'hex');
  const id = crypto.createHash('sha256').update(key).digest('hex').slice(0, 8);
  return { id, key };
}

function devKeyHex(): string {
  try {
    return fs.readFileSync(DEV_KEY_FILE, 'utf8');
  } catch {
    const hex = crypto.randomBytes(32).toString('hex');
    fs.mkdirSync(path.dirname(DEV_KEY_FILE), { recursive: true });
    try {
      fs.writeFileSync(DEV_KEY_FILE, hex, { mode: 0o600, flag: 'wx' });
    } catch (e) {
      // Another process created it first; use theirs.
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
    }
    return fs.readFileSync(DEV_KEY_FILE, 'utf8');
  }
}

function keys(): { current: MasterKey; previous: MasterKey[] } {
  if (override) return override;
  if (cached) return cached;
  const env = process.env.RIDESHARE_ENCRYPTION_KEY;
  let current: MasterKey;
  const prev = process.env.RIDESHARE_ENCRYPTION_KEY_PREVIOUS;
  if (env) current = toMasterKey(env, 'RIDESHARE_ENCRYPTION_KEY');
  else if (process.env.NODE_ENV === 'production') {
    throw new MissingKeyError('RIDESHARE_ENCRYPTION_KEY is not set. Add it to this environment in Vercel.');
  } else if (prev) {
    // A rotation is in progress, so this is a real environment's data: never
    // fall back to the local dev key (audit RS-01).
    throw new MissingKeyError('RIDESHARE_ENCRYPTION_KEY_PREVIOUS is set but RIDESHARE_ENCRYPTION_KEY is not. Set the new key too.');
  } else if (!isLocalDatabase(process.env.DATABASE_URL)) {
    // A shared database (a teammate's, preview, production): data written
    // under this laptop's dev key couldn't be read anywhere else.
    throw new MissingKeyError(
      `DATABASE_URL points at ${hostOf(process.env.DATABASE_URL)}, not this machine. Set RIDESHARE_ENCRYPTION_KEY for that database's environment.`,
    );
  } else {
    current = toMasterKey(devKeyHex(), DEV_KEY_FILE);
    console.warn(`Rideshare: RIDESHARE_ENCRYPTION_KEY isn't set, so using the local dev key in ${DEV_KEY_FILE} (local database only).`);
  }
  cached = { current, previous: prev ? [toMasterKey(prev, 'RIDESHARE_ENCRYPTION_KEY_PREVIOUS')] : [] };
  return cached;
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

function hostOf(url: string | undefined): string {
  try {
    return new URL(url ?? '').hostname || 'an unknown host';
  } catch {
    return 'an unknown host';
  }
}

/** No DATABASE_URL (PGlite in .data/) or one on this machine. */
export function isLocalDatabase(url: string | undefined): boolean {
  return !url || LOCAL_HOSTS.has(hostOf(url));
}

/** Tests only: use these master keys (hex) instead of the environment. Pass null to go back. */
export function setMasterKeysForTests(current: string | null, previous: string[] = []): void {
  override = current
    ? { current: toMasterKey(current, 'test key'), previous: previous.map((p) => toMasterKey(p, 'test key')) }
    : null;
  cached = null;
}

const userKeys = new Map<string, Buffer>();

function userKey(master: MasterKey, userId: number): Buffer {
  const cacheKey = `${master.id}:${userId}`;
  let k = userKeys.get(cacheKey);
  if (!k) {
    k = Buffer.from(crypto.hkdfSync('sha256', master.key, HKDF_SALT, `user:${userId}`, 32));
    userKeys.set(cacheKey, k);
  }
  return k;
}

function aad(prefix: string, field: Field, ownerId: number, tripId: number): Buffer {
  if (prefix === LEGACY_PREFIX) return Buffer.from(`${LEGACY_PREFIX}|${field}|user:${ownerId}`);
  if (!Number.isSafeInteger(tripId) || tripId <= 0) throw new Error(`Rideshare: a ride id is needed to encrypt ${field}.`);
  return Buffer.from(`${PREFIX}|${field}|user:${ownerId}|trip:${tripId}`);
}

/**
 * Encrypts a value under its owner's key, bound to the field, the owner and
 * the ride it's stored on (trips.id, or trip_members.trip_id for a flight).
 * Null stays null.
 */
export function encrypt(value: string | null, field: Field, ownerId: number, tripId: number): string | null {
  if (value === null) return null;
  const master = keys().current;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', userKey(master, ownerId), iv);
  cipher.setAAD(aad(PREFIX, field, ownerId, tripId));
  const body = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return `${PREFIX}.${master.id}.${Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url')}`;
}

/**
 * Decrypts a stored value read from ride `tripId`. Throws DecryptError if it
 * was tampered with, moved, or its key is gone. Legacy rs1 values aren't bound
 * to a ride, so `tripId` isn't checked for them until they're re-encrypted.
 */
export function decrypt(stored: string | null, field: Field, ownerId: number, tripId: number): string | null {
  if (stored === null) return null;
  const [prefix, keyId, payload] = stored.split('.');
  if ((prefix !== PREFIX && prefix !== LEGACY_PREFIX) || !keyId || !payload) throw new DecryptError('Not a Rideshare ciphertext.');
  const { current, previous } = keys();
  const master = [current, ...previous].find((k) => k.id === keyId);
  if (!master) throw new DecryptError(`No key with id ${keyId}. Was the master key rotated without keeping the previous one?`);
  const raw = Buffer.from(payload, 'base64url');
  if (raw.length < 28) throw new DecryptError('Ciphertext is too short.');
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', userKey(master, ownerId), raw.subarray(0, 12));
    decipher.setAAD(aad(prefix, field, ownerId, tripId));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
  } catch {
    throw new DecryptError('Ciphertext failed authentication.');
  }
}

/** The current master key's id (a short hash, safe to print), to check it matches the deployed one. */
export function currentKeyId(): string {
  return keys().current.id;
}

/** True when the current key came from the environment, not the local dev key file. */
export function usingEnvironmentKey(): boolean {
  return Boolean(override || process.env.RIDESHARE_ENCRYPTION_KEY);
}

/**
 * True when a stored value should be re-encrypted: it was written under an
 * older master key, or in the legacy rs1 format that isn't bound to its ride.
 */
export function needsReencrypt(stored: string | null): boolean {
  if (stored === null) return false;
  const [prefix, keyId] = stored.split('.');
  return prefix !== PREFIX || keyId !== keys().current.id;
}
