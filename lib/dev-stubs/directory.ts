// TEMPORARY: replace when the foundation lands.
//
// Stand-in lookups on the foundation's users and groups tables, so Events
// never queries those tables directly. When the foundation lands, the real
// helpers (or queries on its tables) take their place in
// lib/events/foundation.ts.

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
