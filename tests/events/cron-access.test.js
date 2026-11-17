// The daily import's cron route must get past proxy.ts without a session
// cookie (Vercel Cron sends none); everything else still needs one.
// CRON_SECRET is what protects the route itself (app/api/cron/import-events).
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { isPublicPath, safeNextPath, skipsSessionCheck } from '../../lib/auth/cookie.ts';

test('cron routes skip the session-cookie check', () => {
  assert.equal(skipsSessionCheck('/api/cron/import-events'), true);
  assert.equal(skipsSessionCheck('/api/cron/anything-else'), true);
});

test('everything else still needs a session cookie', () => {
  for (const p of ['/', '/events', '/events/12', '/api', '/api/cron', '/api/cronjob', '/api/other', '/events/api/cron/x', '/sign-in']) {
    assert.equal(skipsSessionCheck(p), false, p);
  }
});

test('cron routes are not sign-in pages', () => {
  assert.equal(isPublicPath('/api/cron/import-events'), false);
  assert.equal(safeNextPath('/api/cron/import-events'), '/api/cron/import-events');
});

test('vercel.json crons all point under /api/cron/', async () => {
  const { readFile } = await import('node:fs/promises');
  const { crons = [] } = JSON.parse(await readFile(new URL('../../vercel.json', import.meta.url), 'utf8'));
  assert.ok(crons.length > 0);
  for (const c of crons) assert.equal(skipsSessionCheck(c.path), true, c.path);
});
