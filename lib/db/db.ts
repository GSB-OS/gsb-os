// The app's database helper (foundation). Modules reach it through their own
// foundation file (e.g. lib/events/foundation.ts) or import it from here.
//
// - DATABASE_URL set (your own Neon dev database in .env.local): a `pg` Pool,
//   as in A10.
// - DATABASE_URL not set: PGlite, a real Postgres running inside this
//   process, stored in .data/pglite (gitignored). Development only.
//
// PGlite allows one process at a time, so a lock file stops `npm run db:seed`
// from opening the folder while `npm run dev` has it open.

import fs from 'node:fs';
import path from 'node:path';

export type Row = Record<string, unknown>;

export interface Db {
  /** One statement with $1, $2, ... placeholders. Returns the rows. */
  query<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  /** Several statements, no parameters (migration files). */
  exec(sql: string): Promise<void>;
  /** Runs `fn` inside begin ... commit on one connection; rolls back on error. */
  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
  close(): Promise<void>;
  readonly kind: 'pg' | 'pglite';
}

export class DatabaseLockedError extends Error {}

export const DATA_DIR = path.join(process.cwd(), '.data', 'pglite');
const LOCK_FILE = path.join(process.cwd(), '.data', 'pglite.lock');

const g = globalThis as typeof globalThis & { __gsbDb?: Promise<Db> };

/** The app's database, opened once per process (cached across hot reloads). */
export function getDb(): Promise<Db> {
  g.__gsbDb ??= openDb().catch((e) => {
    g.__gsbDb = undefined;
    throw e;
  });
  return g.__gsbDb;
}

/** Closes the cached database (scripts call this before exiting). */
export async function closeDb(): Promise<void> {
  const db = g.__gsbDb;
  g.__gsbDb = undefined;
  if (db) await (await db).close();
}

async function openDb(): Promise<Db> {
  if (process.env.DATABASE_URL) return openPool(process.env.DATABASE_URL);
  if (process.env.NODE_ENV === 'production') {
    throw new Error('DATABASE_URL is not set. The local PGlite database is for development only.');
  }
  return openPgliteDir(DATA_DIR);
}

/**
 * A pg Pool on its own, outside the app's cached database. The Events
 * concurrency test uses it with `searchPath` set to a throwaway schema, so it
 * never touches the tables in your dev database. (From Events PR #28.)
 */
export function openPool(connectionString: string, { searchPath }: { searchPath?: string } = {}): Promise<Db> {
  return openPoolWith(connectionString, searchPath ? `-c search_path=${searchPath}` : undefined);
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const TLS_MODES = new Set(['require', 'verify-ca', 'verify-full']);

/**
 * Refuses a DATABASE_URL that could connect without TLS (SA-12). Neon's
 * connection strings already end in ?sslmode=require; a database on this
 * machine is exempt.
 */
export function assertTlsUrl(connectionString: string): void {
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error('DATABASE_URL is not a valid postgres:// URL. Copy it again from Neon.');
  }
  if (LOCAL_HOSTS.has(url.hostname)) return;
  if (!TLS_MODES.has(url.searchParams.get('sslmode') ?? '')) {
    throw new Error(
      `DATABASE_URL for ${url.hostname} must end in ?sslmode=require (or verify-full) so the connection is encrypted. ` +
        'Copy it again from Neon, which includes it.',
    );
  }
}

async function openPoolWith(connectionString: string, options?: string): Promise<Db> {
  assertTlsUrl(connectionString);
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString, options });
  // The server may close idle connections; without a listener that would
  // crash the process. The pool replaces the connection on its own.
  pool.on('error', (e) => console.error('Idle database connection closed:', e.message));

  type Client = { query: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }> };
  const wrap = (c: Client, transaction: Db['transaction'], close: () => Promise<void>): Db => ({
    kind: 'pg',
    query: async <T,>(sql: string, params?: unknown[]) => (await c.query(sql, params)).rows as T[],
    exec: async (sql) => void (await c.query(sql)),
    transaction,
    close,
  });

  const db: Db = wrap(
    pool,
    async (fn) => {
      const client = await pool.connect();
      try {
        await client.query('begin');
        const nested = () => Promise.reject(new Error('Nested transactions are not supported.'));
        const result = await fn(wrap(client, nested, async () => {}));
        await client.query('commit');
        return result;
      } catch (e) {
        await client.query('rollback').catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    },
    () => pool.end(),
  );
  return db;
}

/** Opens PGlite on a folder, holding the lock file while it's open. */
async function openPgliteDir(dir: string): Promise<Db> {
  takeLock();
  try {
    const { PGlite } = await import('@electric-sql/pglite');
    fs.mkdirSync(dir, { recursive: true });
    const pglite = await PGlite.create(dir);
    const db = wrapPglite(pglite);
    const close = db.close;
    return { ...db, close: async () => { await close(); releaseLock(); } };
  } catch (e) {
    releaseLock();
    throw e;
  }
}

type PgliteLike = {
  query: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }>;
  exec: (sql: string) => Promise<unknown>;
  transaction?: <T>(fn: (tx: PgliteLike) => Promise<T>) => Promise<T>;
  close?: () => Promise<void>;
};

/** Wraps a PGlite instance (or transaction). Tests use it with `new PGlite()`. */
export function wrapPglite(p: PgliteLike): Db {
  return {
    kind: 'pglite',
    query: async <T,>(sql: string, params?: unknown[]) => (await p.query(sql, params)).rows as T[],
    exec: async (sql) => void (await p.exec(sql)),
    transaction: async (fn) => {
      if (!p.transaction) throw new Error('Nested transactions are not supported.');
      return p.transaction((tx) => fn(wrapPglite(tx)));
    },
    close: async () => { await p.close?.(); },
  };
}

function takeLock() {
  fs.mkdirSync(path.dirname(LOCK_FILE), { recursive: true });
  try {
    const pid = Number(fs.readFileSync(LOCK_FILE, 'utf8'));
    if (pid && pid !== process.pid && isAlive(pid)) {
      throw new DatabaseLockedError(
        `The local database in .data/ is open in another process (pid ${pid}), ` +
          'probably `npm run dev`. Stop it with Ctrl+C, then run this again.',
      );
    }
  } catch (e) {
    if (e instanceof DatabaseLockedError) throw e;
    // No lock file yet, or an unreadable one: take it.
  }
  fs.writeFileSync(LOCK_FILE, String(process.pid));
  // A process stopped with Ctrl+C skips 'exit', but its pid is then dead, so
  // the next takeLock() treats the leftover file as stale.
  process.once('exit', releaseLock);
}

function releaseLock() {
  try {
    if (Number(fs.readFileSync(LOCK_FILE, 'utf8')) === process.pid) fs.unlinkSync(LOCK_FILE);
  } catch {
    // Already gone.
  }
}

function isAlive(pid: number) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}
