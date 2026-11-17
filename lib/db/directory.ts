// Lookups on the foundation's users and groups tables, so modules never
// query those tables directly. Written by Alejandro for Events (PR #28).
// Returns names only: never emails or anything else about a user.

import type { Db } from './db.ts';

export type Group = { id: number; name: string };

/** Every group, by name, for the "Host group" field. */
export async function listGroups(db: Db): Promise<Group[]> {
  return db.query<Group>('select id, name from groups order by name, id');
}

/** One group, or null if it doesn't exist. */
export async function getGroup(db: Db, id: number): Promise<Group | null> {
  const rows = await db.query<Group>('select id, name from groups where id = $1', [id]);
  return rows[0] ?? null;
}

/** Display names of users, by id. Ids with no user are left out. */
export async function getUserNames(db: Db, ids: number[]): Promise<Map<number, string>> {
  if (ids.length === 0) return new Map();
  const rows = await db.query<{ id: number; name: string }>('select id, name from users where id = any($1)', [ids]);
  return new Map(rows.map((r) => [r.id, r.name]));
}

export type GroupWithSlug = Group & { slug: string };

/** Every group with its URL slug, by name (Announcements' group directory). */
export async function listGroupsWithSlugs(db: Db): Promise<GroupWithSlug[]> {
  return db.query<GroupWithSlug>('select id, name, slug from groups order by name, id');
}

/** One group by its URL slug, or null. */
export async function getGroupBySlug(db: Db, slug: string): Promise<GroupWithSlug | null> {
  const rows = await db.query<GroupWithSlug>('select id, name, slug from groups where slug = $1', [slug]);
  return rows[0] ?? null;
}
