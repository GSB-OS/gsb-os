// Seed users and groups (foundation), and which seed leader leads which
// group. Safe to run again: users are matched by email (through its lookup
// hash) and groups by slug.
//
// The seed only changes users it created itself (users.seeded). If someone
// signed up with a test address before the seed ran, their account is left
// exactly as it is, so the seed can never hand a stranger a role or a group
// to lead, or keep their password on a seeded admin (issue #45).

import type { Db } from './db.ts';
import { hashPassword, verifyPassword } from '../auth/password.ts';
import { setPasswordHash, setUserRole } from '../auth/session.ts';
import { SEED_GROUP_LEADERS, SEED_GROUPS, SEED_USERS, type SeedGroup, type SeedUser } from './seed-data.ts';
import { emailHashes, firstByHash, insertUser, updateUserName } from './users.ts';
import type { Role } from '../types.ts';

export type SeedUsersResult = { created: string[]; updated: string[]; skipped: string[] };

/**
 * Creates the seed users and groups, updates seed users the seed made
 * earlier, and adds the seed leader to the groups they lead. With `password`,
 * every seed user gets that password. Without it, existing passwords are kept
 * and new seed users have none (they can't sign in). A role change that
 * lowers a seed user's role, or a new password, ends that user's sessions.
 * Users the seed didn't create are listed in `skipped`. They are never
 * changed and never made to lead a group.
 */
export async function seedUsersAndGroups(db: Db, { password }: { password?: string } = {}): Promise<SeedUsersResult> {
  const result: SeedUsersResult = { created: [], updated: [], skipped: [] };
  const passwordHash = password ? await hashPassword(password) : null;
  // Ids of the seed users the seed owns (created or updated), by key.
  const own = new Map<SeedUser['key'], number>();
  for (const u of SEED_USERS) {
    const hashes = emailHashes(u.email);
    const rows = await db.query<{ id: number; role: Role; seeded: boolean; password_hash: string | null; email_hash: string }>(
      'select id, role, seeded, password_hash, email_hash from users where email_hash = any($1)',
      [hashes],
    );
    const row = firstByHash(rows, hashes);
    if (!row) {
      own.set(u.key, (await insertUser(db, { email: u.email, name: u.name, role: u.role, passwordHash, seeded: true, emailVerified: true })).id);
      result.created.push(u.email);
      continue;
    }
    if (!row.seeded && row.password_hash === null) {
      // Left by the seed before users.seeded existed. Sign-up always sets a
      // password, so a test address with none was made by the seed, and
      // nobody can sign in to it. Migration 003 can't find these rows because
      // their email is encrypted, so they're marked here.
      await db.query('update users set seeded = true where id = $1', [row.id]);
    } else if (!row.seeded) {
      result.skipped.push(u.email);
      continue;
    }
    await updateUserName(db, row.id, u.name);
    // Test addresses have no inbox, so the seed's own users count as verified.
    await db.query('update users set email_verified_at = coalesce(email_verified_at, now()) where id = $1', [row.id]);
    if (row.role !== u.role) await setUserRole(db, row.id, u.role);
    // Only when the password actually changes, so reseeding with the same
    // one doesn't sign the test users out.
    if (password && passwordHash && !(await verifyPassword(password, row.password_hash))) {
      await setPasswordHash(db, row.id, passwordHash);
    }
    own.set(u.key, row.id);
    result.updated.push(u.email);
  }
  for (const grp of SEED_GROUPS) {
    await db.query(
      `insert into groups (name, slug) values ($1, $2)
       on conflict (slug) do update set name = excluded.name`,
      [grp.name, grp.slug],
    );
  }
  const groups = await seedGroupIds(db);
  for (const { user, group } of SEED_GROUP_LEADERS) {
    const userId = own.get(user);
    if (userId === undefined) continue;
    await db.query('insert into group_leaders (group_id, user_id) values ($1, $2) on conflict do nothing', [
      groups[group],
      userId,
    ]);
  }
  return result;
}

/**
 * Why the seed must not run with these settings, or null if it may. The seed
 * creates an admin with a shared password and replaces events, so it only
 * runs when someone has said this database is a dev or preview one:
 *
 * - NODE_ENV and VERCEL_ENV aren't production.
 * - SEED_ALLOWED=1 is set. Put it in .env.local only next to a dev or
 *   preview DATABASE_URL (or none, for the local PGlite database).
 * - If PRODUCTION_DATABASE_HOST is set (one host or several, comma
 *   separated), DATABASE_URL's host isn't one of them. Neon's pooled host
 *   (ep-name-pooler.region...) counts as the same as its direct host.
 */
export function seedRefusal(env: Record<string, string | undefined> = process.env): string | null {
  if (env.NODE_ENV === 'production' || env.VERCEL_ENV === 'production') {
    return 'db:seed is for dev and preview databases, and NODE_ENV or VERCEL_ENV says production. Unset it to run the seed.';
  }
  if (env.SEED_ALLOWED !== '1') {
    return 'db:seed needs SEED_ALLOWED=1. Add it to .env.local only if DATABASE_URL is a dev or preview database, or unset.';
  }
  const productionHosts = (env.PRODUCTION_DATABASE_HOST ?? '').split(',').map(neonHost).filter(Boolean);
  if (env.DATABASE_URL && productionHosts.length) {
    let host: string;
    try {
      host = neonHost(new URL(env.DATABASE_URL).hostname);
    } catch {
      return "DATABASE_URL isn't a valid connection string, so db:seed can't check that it isn't production.";
    }
    if (productionHosts.includes(host)) {
      return 'DATABASE_URL points at the production database (PRODUCTION_DATABASE_HOST). Use a dev or preview database.';
    }
  }
  return null;
}

/** Lowercase, with Neon's "-pooler" suffix taken off the first label. */
const neonHost = (host: string) => host.trim().toLowerCase().replace(/^([^.]+)-pooler\./, '$1.');

/** Ids of the seeded users, by key. Throws if the seed hasn't run. */
export async function seedUserIds(db: Db): Promise<Record<SeedUser['key'], number>> {
  const rows = await db.query<{ id: number; email_hash: string }>(
    'select id, email_hash from users where email_hash = any($1)',
    [SEED_USERS.flatMap((u) => emailHashes(u.email))],
  );
  return Object.fromEntries(
    SEED_USERS.map((u) => [u.key, required(firstByHash(rows, emailHashes(u.email))?.id, u.email)]),
  ) as Record<SeedUser['key'], number>;
}

/** Ids of the seeded groups, by key. Throws if the seed hasn't run. */
export async function seedGroupIds(db: Db): Promise<Record<SeedGroup['key'], number>> {
  const rows = await db.query<{ id: number; slug: string }>('select id, slug from groups where slug = any($1)', [
    SEED_GROUPS.map((grp) => grp.slug),
  ]);
  const bySlug = new Map(rows.map((r) => [r.slug, r.id]));
  return Object.fromEntries(SEED_GROUPS.map((grp) => [grp.key, required(bySlug.get(grp.slug), grp.slug)])) as Record<
    SeedGroup['key'],
    number
  >;
}

function required(id: number | undefined, what: string): number {
  if (id === undefined) throw new Error(`Seed row ${what} is missing. Run npm run db:seed.`);
  return id;
}
