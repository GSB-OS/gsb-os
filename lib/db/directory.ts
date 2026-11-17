// Lookups on the foundation's users and groups tables, so modules never
// query those tables directly. Written by Alejandro for Events (PR #28).
// Returns names, and emails only through getContactEmails().
//
// Names and emails are encrypted per student (lib/crypto), so they can't be
// joined, searched or sorted in SQL: fetch ids in your query, then names here.

import type { Db } from './db.ts';
import { decodeUser, USER_COLUMNS, type UserRow } from './users.ts';

export type Group = { id: number; name: string };

/** Every group, by name, for the "Host group" field. */
export async function listGroups(db: Db): Promise<Group[]> {
  return db.query<Group>('select id, name from groups order by name, id');
}

/** The groups a user leads (group_leaders), by name. Admins need no rows to post for any group. */
export async function listGroupsLedBy(db: Db, userId: number): Promise<Group[]> {
  return db.query<Group>(
    `select g.id, g.name from groups g join group_leaders gl on gl.group_id = g.id
      where gl.user_id = $1 order by g.name, g.id`,
    [userId],
  );
}

/** True when the user leads the group. */
export async function leadsGroup(db: Db, userId: number, groupId: number): Promise<boolean> {
  const rows = await db.query('select 1 from group_leaders where user_id = $1 and group_id = $2', [userId, groupId]);
  return rows.length > 0;
}

/** One group, or null if it doesn't exist. */
export async function getGroup(db: Db, id: number): Promise<Group | null> {
  const rows = await db.query<Group>('select id, name from groups where id = $1', [id]);
  return rows[0] ?? null;
}

/** Display names of users, by id. Ids with no user are left out. */
export async function getUserNames(db: Db, ids: number[]): Promise<Map<number, string>> {
  if (ids.length === 0) return new Map();
  const users = await usersById(db, ids);
  return new Map(users.map((u) => [u.id, u.name]));
}

/**
 * Stanford emails of users, by id, for "Contact seller"-style mailto links
 * shown to signed-in students. Look them up when rendering; don't copy them
 * into your module's tables.
 */
export async function getContactEmails(db: Db, ids: number[]): Promise<Map<number, string>> {
  if (ids.length === 0) return new Map();
  const users = await usersById(db, ids);
  return new Map(users.map((u) => [u.id, u.email]));
}

async function usersById(db: Db, ids: number[]) {
  const rows = await db.query<UserRow>(
    `select ${USER_COLUMNS} from users u where u.id = any($1) and u.data_key is not null`,
    [[...new Set(ids)]],
  );
  return rows.map(decodeUser);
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
