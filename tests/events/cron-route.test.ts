// The daily import's cron route (app/api/cron/import-events/route.ts) on
// Vercel: its function limits, CRON_SECRET handling, and the JSON summary it
// returns. The database and the import itself are replaced by fakes, so this
// never touches the network or a database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

import { IMPORT_LIMITS } from '../../lib/events/import/limits.js';
import { MIN_DELAY_SECONDS } from '../../lib/events/import/run.ts';

const SUMMARY = {
  startedAt: '2026-11-17T13:00:00.000Z',
  finishedAt: '2026-11-17T13:03:20.000Z',
  sources: [
    { source: 'stanford_events', status: 'ok', fetched: 40, imported: 12, added: 2, updated: 10, removed: 0 },
    { source: 'gsb_site', status: 'ok', fetched: 9, imported: 7, added: 1, updated: 6, removed: 0, duplicates: 2 },
    { source: 'stanford_live', status: 'skipped', fetched: 0, imported: 0, added: 0, updated: 0, removed: 0 },
  ],
};

// The route imports these through Next's "@/" alias; hand it fakes instead.
// globalThis.importBehavior tells the fake runImport what to do.
const fakes: Record<string, string> = {
  '@/lib/events/foundation.ts': 'export const getDb = async () => ({ fake: true });',
  '@/lib/events/import/run.ts': `export async function runImport(db) {
    globalThis.importCalls = (globalThis.importCalls ?? 0) + 1;
    if (globalThis.importBehavior === 'throw') throw new Error('connection refused at db.internal:5432');
    return ${JSON.stringify(SUMMARY)};
  }`,
  '@/lib/events/limits.ts': `export async function pruneActionLog(db, { now }) {
    globalThis.pruneCalls = (globalThis.pruneCalls ?? 0) + 1;
    globalThis.pruneNow = now;
    if (globalThis.pruneBehavior === 'throw') throw new Error('relation event_action_log does not exist');
    return 3;
  }`,
};
registerHooks({
  resolve: (specifier, context, nextResolve) =>
    specifier in fakes
      ? { url: `data:text/javascript,${encodeURIComponent(fakes[specifier])}`, shortCircuit: true }
      : nextResolve(specifier, context),
});
const route = await import('../../app/api/cron/import-events/route.ts');

const g = globalThis as {
  importCalls?: number; importBehavior?: string; pruneCalls?: number; pruneBehavior?: string; pruneNow?: Date;
};
const call = (authorization?: string) =>
  route.GET(new Request('https://example.test/api/cron/import-events', {
    headers: authorization ? { authorization } : {},
  }));

async function withSecret<T>(secret: string | undefined, fn: () => Promise<T>): Promise<T> {
  const before = process.env.CRON_SECRET;
  if (secret === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = secret;
  const errors: unknown[][] = [];
  const consoleError = console.error;
  console.error = (...args: unknown[]) => { errors.push(args); };
  try {
    return await fn();
  } finally {
    console.error = consoleError;
    if (before === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = before;
  }
}

test('runs on Node.js with Vercel’s 300 s limit, never cached', () => {
  assert.equal(route.runtime, 'nodejs');
  assert.equal(route.maxDuration, 300);
  assert.equal(route.dynamic, 'force-dynamic');
});

test('the whole run fits inside maxDuration, with gsb.stanford.edu’s 10 s crawl delay', () => {
  const gsbDelayMs = MIN_DELAY_SECONDS['www.gsb.stanford.edu'] * 1000;
  assert.ok(gsbDelayMs >= 10_000);
  // Worst case for the GSB site: robots.txt + every listing page + every capped event page,
  // each a crawl delay apart.
  const gsbRequests = 1 + IMPORT_LIMITS.gsbMaxListingPages + IMPORT_LIMITS.gsbMaxEventPages;
  assert.ok(gsbRequests * gsbDelayMs <= IMPORT_LIMITS.runBudgetMs, 'the GSB detail page cap fits the run budget');
  // No request starts after the budget; the last one can still take a full timeout, then saving.
  const headroomMs = route.maxDuration * 1000 - IMPORT_LIMITS.runBudgetMs - IMPORT_LIMITS.requestTimeoutMs;
  assert.ok(headroomMs >= 30_000, `only ${headroomMs} ms left to save and respond`);
});

test('without CRON_SECRET it refuses with 503 and does not run', async () => {
  g.importCalls = 0;
  const res = await withSecret(undefined, () => call('Bearer anything'));
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { error: 'The import is not set up on this deployment.' });
  assert.equal(g.importCalls, 0);
});

test('a missing or wrong bearer token gets 401 and does not run', async () => {
  g.importCalls = 0;
  g.pruneCalls = 0;
  for (const header of [undefined, 'Bearer wrong', 'Bearer s3cret-but-longer', 's3cret']) {
    const res = await withSecret('s3cret', () => call(header));
    assert.equal(res.status, 401, String(header));
  }
  assert.equal(g.importCalls, 0);
  assert.equal(g.pruneCalls, 0);
});

test('with the right token it runs the import once and returns the per-source summary as JSON', async () => {
  g.importCalls = 0;
  g.importBehavior = 'ok';
  const res = await withSecret('s3cret', () => call('Bearer s3cret'));
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') ?? '', /application\/json/);
  assert.deepEqual(await res.json(), SUMMARY);
  assert.equal(g.importCalls, 1);
});

test('if the import throws, it returns a friendly 500 without the error details', async () => {
  g.importBehavior = 'throw';
  const res = await withSecret('s3cret', () => call('Bearer s3cret'));
  g.importBehavior = 'ok';
  assert.equal(res.status, 500);
  const body = await res.text();
  assert.deepEqual(JSON.parse(body), { error: 'The import failed. See the function logs.' });
  assert.doesNotMatch(body, /db\.internal|connection refused/);
});

test('with the right token it also deletes old sign-up and leave log rows, once', async () => {
  g.importCalls = 0;
  g.pruneCalls = 0;
  g.importBehavior = 'ok';
  const before = Date.now();
  const res = await withSecret('s3cret', () => call('Bearer s3cret'));
  assert.equal(res.status, 200);
  assert.equal(g.pruneCalls, 1);
  assert.ok(g.pruneNow instanceof Date && g.pruneNow.getTime() >= before, 'pruned as of now');
  assert.equal(g.importCalls, 1);
});

test('if the cleanup throws, the import still runs and returns its summary', async () => {
  g.importCalls = 0;
  g.importBehavior = 'ok';
  g.pruneBehavior = 'throw';
  const res = await withSecret('s3cret', () => call('Bearer s3cret'));
  g.pruneBehavior = 'ok';
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), SUMMARY);
  assert.equal(g.importCalls, 1);
});
