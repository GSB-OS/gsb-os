// POST /api/events/share (app/api/events/share/route.ts): the secret, the
// size limit, and that a bad list saves nothing. The database is a fake.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

import { skipsSessionCheck } from '../../lib/auth/cookie.ts';

const fakes: Record<string, string> = {
  '@/lib/events/foundation.ts': `export const getDb = async () => ({
    transaction: async (fn) => fn({ query: async () => { globalThis.saved = (globalThis.saved ?? 0) + 1; return [{ inserted: true }]; } }),
  });`,
};
registerHooks({
  resolve: (specifier, context, nextResolve) => {
    if (specifier in fakes) return { url: `data:text/javascript,${encodeURIComponent(fakes[specifier])}`, shortCircuit: true };
    if (specifier === '@/lib/events/shared-events.ts') return { url: new URL('../../lib/events/shared-events.ts', import.meta.url).href, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
const route = await import('../../app/api/events/share/route.ts');
const g = globalThis as { saved?: number };

const event = {
  source: 'blast', externalId: 'b1', title: 'Board game night', startsAt: '2026-12-02T18:30:00-08:00',
  endsAt: '2026-12-02T20:00:00-08:00', postedBy: 'Gaming Club', category: 'social',
};
const post = (body: string, authorization?: string) =>
  route.POST(new Request('https://example.test/api/events/share', { method: 'POST', body, headers: authorization ? { authorization } : {} }));

async function withSecret<T>(secret: string | undefined, fn: () => Promise<T>): Promise<T> {
  const before = process.env.EVENTS_SHARE_SECRET;
  if (secret === undefined) delete process.env.EVENTS_SHARE_SECRET;
  else process.env.EVENTS_SHARE_SECRET = secret;
  try {
    return await fn();
  } finally {
    if (before === undefined) delete process.env.EVENTS_SHARE_SECRET;
    else process.env.EVENTS_SHARE_SECRET = before;
  }
}

test('off without the secret', () => withSecret(undefined, async () => {
  assert.equal((await post(JSON.stringify([event]), 'Bearer x')).status, 503);
}));

test('401 without the right secret, and nothing saved', () => withSecret('s3cret-value', async () => {
  g.saved = 0;
  for (const auth of [undefined, 'Bearer wrong', 's3cret-value', 'Bearer s3cret-valu', 'bearer s3cret-value']) {
    assert.equal((await post(JSON.stringify([event]), auth)).status, 401, String(auth));
  }
  assert.equal(g.saved, 0);
}));

test('saves a good list with the secret', () => withSecret('s3cret-value', async () => {
  g.saved = 0;
  const res = await post(JSON.stringify([event]), 'Bearer s3cret-value');
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { added: 1, updated: 0 });
  assert.equal(g.saved, 1);
}));

test('a bad list: 400 with the problems, and nothing saved', () => withSecret('s3cret-value', async () => {
  g.saved = 0;
  const res = await post(JSON.stringify([{ ...event, url: 'http://x.com' }]), 'Bearer s3cret-value');
  assert.equal(res.status, 400);
  assert.match((await res.json()).problems[0], /^Event 1/);
  assert.equal(g.saved, 0);
}));

test('a huge body is refused before it is read as JSON', () => withSecret('s3cret-value', async () => {
  assert.equal((await post('x'.repeat(500_001), 'Bearer s3cret-value')).status, 413);
}));

test('the proxy lets it through without a session; the secret protects it', () => {
  assert.equal(skipsSessionCheck('/api/events/share'), true);
  for (const p of ['/api/events', '/api/events/share/x', '/api/events/sharex', '/events/shared']) assert.equal(skipsSessionCheck(p), false, p);
});
