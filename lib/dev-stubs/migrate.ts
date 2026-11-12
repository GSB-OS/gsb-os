// TEMPORARY: replace when the foundation lands.
//
// Stand-in migration runner until the foundation picks a migration tool.
// Applies, in order, the stand-in users/groups schema and then every .sql file
// in db/migrations/events/, each once, recorded in schema_migrations.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Db } from './db.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export type Migration = { name: string; sql: string };

/** Every migration, in the order it runs. */
export function listMigrations(root: string = ROOT): Migration[] {
  const stub = 'lib/dev-stubs/schema.sql';
  const eventsDir = 'db/migrations/events';
  const events = fs
    .readdirSync(path.join(root, eventsDir))
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((f) => `${eventsDir}/${f}`);
  return [stub, ...events].map((name) => ({ name, sql: fs.readFileSync(path.join(root, name), 'utf8') }));
}

/** Applies migrations that haven't run yet. Returns their names. */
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
  return applied;
}
