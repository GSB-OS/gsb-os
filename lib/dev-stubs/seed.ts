// TEMPORARY: replace when the foundation lands.
//
// Stand-in for the foundation seed script's users and groups. Safe to run
// again: rows are matched by email and slug.

import type { Db } from './db.ts';
import { SEED_GROUPS, SEED_USERS, type SeedGroup, type SeedUser } from './seed-data.ts';

export async function seedUsersAndGroups(db: Db): Promise<void> {
  for (const u of SEED_USERS) {
    await db.query(
      `insert into users (email, name, role) values ($1, $2, $3)
       on conflict (email) do update set name = excluded.name, role = excluded.role`,
      [u.email, u.name, u.role],
    );
  }
  for (const grp of SEED_GROUPS) {
    await db.query(
      `insert into groups (name, slug) values ($1, $2)
       on conflict (slug) do update set name = excluded.name`,
      [grp.name, grp.slug],
    );
  }
}

/** Ids of the seeded users, by key. Throws if the seed hasn't run. */
export async function seedUserIds(db: Db): Promise<Record<SeedUser['key'], number>> {
  const rows = await db.query<{ id: number; email: string }>(
    'select id, email from users where email = any($1)',
    [SEED_USERS.map((u) => u.email)],
  );
  const byEmail = new Map(rows.map((r) => [r.email, r.id]));
  return Object.fromEntries(SEED_USERS.map((u) => [u.key, required(byEmail.get(u.email), u.email)])) as Record<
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
