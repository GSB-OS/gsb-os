// Migration runner. Applies every .sql file under db/migrations/, each once,
// recorded by path in schema_migrations:
//
//   1. db/migrations/foundation/  (users, sessions, groups: everything else
//      references them)
//   2. every other module folder, in alphabetical order (events, ...)
//
// Within a folder, files run in name order (001_..., 002_...).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Db } from './db.ts';
import { encryptExistingUsers } from './users.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MIGRATIONS_DIR = 'db/migrations';
const FIRST = 'foundation';

export type Migration = { name: string; sql: string };

/** Every migration, in the order it runs. */
export function listMigrations(root: string = ROOT): Migration[] {
  const base = path.join(root, MIGRATIONS_DIR);
  const folders = fs
    .readdirSync(base, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort((a, b) => (a === FIRST ? -1 : b === FIRST ? 1 : a.localeCompare(b)));
  const names = folders.flatMap((folder) =>
    fs
      .readdirSync(path.join(base, folder))
      .filter((f) => f.endsWith('.sql'))
      .sort()
      .map((f) => `${MIGRATIONS_DIR}/${folder}/${f}`),
  );
  return names.map((name) => ({ name, sql: fs.readFileSync(path.join(root, name), 'utf8') }));
}

/**
 * Applies migrations that haven't run yet, then encrypts any users rows that
 * still need it (see encryptExistingUsers). Returns the migrations' names.
 */
export async function migrate(db: Db, migrations: Migration[] = listMigrations()): Promise<string[]> {
  await db.exec(`create table if not exists schema_migrations (
    name text primary key,
    applied_at timestamptz not null default now()
  )`);
  const done = new Set(
    (await db.query<{ name: string }>('select name from schema_migrations')).map((r) => r.name),
  );
  const applied: string[] = [];
  for (const m of migrations) {
    if (done.has(m.name)) continue;
    await db.transaction(async (tx) => {
      await tx.exec(m.sql);
      await tx.query('insert into schema_migrations (name) values ($1)', [m.name]);
    });
    applied.push(m.name);
  }
  await encryptExistingUsers(db);
  return applied;
}
