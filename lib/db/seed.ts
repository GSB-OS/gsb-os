// Seed users and groups (foundation), and which seed leader leads which
// group. Safe to run again: users are matched by email (through its lookup
// hash) and groups by slug.

import type { Db } from './db.ts';
import { SEED_GROUP_LEADERS, SEED_GROUPS, SEED_USERS, type SeedGroup, type SeedUser } from './seed-data.ts';
import { emailIndex } from '../crypto/index.ts';
import { insertUser, updateUserName } from './users.ts';

/**
 * Inserts or updates the seed users and groups, and adds the seed leader to
 * the groups they lead. With `passwordHash`, every
 * seed user gets that password; without it, existing passwords are kept and
 * new seed users have none (they can't sign in).
 */
export async function seedUsersAndGroups(db: Db, { passwordHash }: { passwordHash?: string } = {}): Promise<void> {
  for (const u of SEED_USERS) {
    const [existing] = await db.query<{ id: number }>('select id from users where email_hash = $1', [emailIndex(u.email)]);
    if (!existing) {
      await insertUser(db, { email: u.email, name: u.name, role: u.role, passwordHash: passwordHash ?? null });
      continue;
    }
    await updateUserName(db, existing.id, u.name);
    await db.query('update users set role = $2, password_hash = coalesce($3, password_hash) where id = $1', [
      existing.id,
      u.role,
      passwordHash ?? null,
    ]);
  }
  for (const grp of SEED_GROUPS) {
    await db.query(
      `insert into groups (name, slug) values ($1, $2)
       on conflict (slug) do update set name = excluded.name`,
      [grp.name, grp.slug],
    );
  }
  const users = await seedUserIds(db);
  const groups = await seedGroupIds(db);
  for (const { user, group } of SEED_GROUP_LEADERS) {
    await db.query(
      'insert into group_leaders (group_id, user_id) values ($1, $2) on conflict do nothing',
      [groups[group], users[user]],
    );
  }
}

/** Ids of the seeded users, by key. Throws if the seed hasn't run. */
export async function seedUserIds(db: Db): Promise<Record<SeedUser['key'], number>> {
  const rows = await db.query<{ id: number; email_hash: string }>(
    'select id, email_hash from users where email_hash = any($1)',
    [SEED_USERS.map((u) => emailIndex(u.email))],
  );
  const byHash = new Map(rows.map((r) => [r.email_hash, r.id]));
  return Object.fromEntries(SEED_USERS.map((u) => [u.key, required(byHash.get(emailIndex(u.email)), u.email)])) as Record<
    SeedUser['key'],
    number
  >;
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
