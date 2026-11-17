import { test, describe, mock } from 'node:test';
import assert from 'node:assert/strict';

import { isSameOrigin, logError } from '../../lib/marketplace/http.ts';

const req = (origin, host = 'gsb-os.vercel.app', extra = {}) =>
  new Request('http://internal:3000/marketplace/photos', {
    method: 'POST',
    headers: { ...(origin ? { origin } : {}), ...(host ? { host } : {}), ...extra },
  });

describe('isSameOrigin (security audit SA-27)', () => {
  test('Origin matching the Host passes, whatever request.url says', () => {
    assert.equal(isSameOrigin(req('https://gsb-os.vercel.app')), true);
    assert.equal(isSameOrigin(req('http://localhost:3000', 'localhost:3000')), true);
    assert.equal(isSameOrigin(req('http://127.0.0.1:3000', '127.0.0.1:3000')), true);
  });
  test("behind Vercel's proxy, X-Forwarded-Host counts", () => {
    assert.equal(isSameOrigin(req('https://gsb-os.vercel.app', 'internal', { 'x-forwarded-host': 'gsb-os.vercel.app' })), true);
  });
  test('another site, a look-alike, a different port, a missing or a broken Origin are refused', () => {
    for (const o of ['https://evil.example', 'https://gsb-os.vercel.app.evil.example', 'https://gsb-os.vercel.app:8443', 'null', 'not a url', undefined]) {
      assert.equal(isSameOrigin(req(o)), false, String(o));
    }
  });
  test('no Host header at all is refused', () => {
    assert.equal(isSameOrigin(req('https://gsb-os.vercel.app', null)), false);
  });
});

describe('logError (security audit SA-26)', () => {
  test('logs the code and message, never the detail', (t) => {
    const spy = t.mock.method(console, 'error', () => {});
    logError('Saving failed', { code: '23514', message: 'violates check constraint', detail: 'Failing row contains (jane@stanford.edu)' });
    logError('Other', null);
    assert.deepEqual(spy.mock.calls.map((c) => c.arguments.join(' ')), [
      'Saving failed [23514]: violates check constraint',
      'Other: unknown error',
    ]);
  });
});
