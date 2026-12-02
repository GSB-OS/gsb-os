// Security headers (security audit SA-13): the per-request CSP from proxy.ts
// and the static headers from next.config.mjs. The session check in proxy.ts
// must work exactly as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { NextRequest } from 'next/server.js';

import { contentSecurityPolicy, newNonce } from '../../lib/csp.ts';
import nextConfig from '../../next.config.mjs';

// The next package has no exports map, so plain Node only finds
// "next/server.js". Next's bundler resolves proxy.ts's "next/server" itself.
registerHooks({
  resolve: (specifier, context, nextResolve) => nextResolve(specifier === 'next/server' ? 'next/server.js' : specifier, context),
});
const { proxy } = await import('../../proxy.ts');

const directive = (csp: string, name: string) => csp.split('; ').find((d) => d.split(' ')[0] === name);

test('nonces are random and base64', () => {
  const a = newNonce();
  assert.match(a, /^[A-Za-z0-9+/]{22}==$/);
  assert.notEqual(a, newNonce());
});

test('production CSP: scripts and styles need the nonce, no eval, no framing', () => {
  const csp = contentSecurityPolicy('abc', { dev: false, https: true });
  assert.equal(directive(csp, 'script-src'), "script-src 'self' 'nonce-abc' 'strict-dynamic'");
  assert.equal(directive(csp, 'style-src'), "style-src 'self' 'nonce-abc'");
  assert.equal(directive(csp, 'frame-ancestors'), "frame-ancestors 'none'");
  assert.equal(directive(csp, 'object-src'), "object-src 'none'");
  assert.ok(directive(csp, 'upgrade-insecure-requests'));
  assert.doesNotMatch(csp, /unsafe-eval/);
});

test('development CSP allows eval for the error overlay, and no https upgrade on plain http', () => {
  const csp = contentSecurityPolicy('abc', { dev: true, https: false });
  assert.match(directive(csp, 'script-src') ?? '', /'unsafe-eval'/);
  assert.equal(directive(csp, 'upgrade-insecure-requests'), undefined);
});

const request = (path: string, cookie?: string) =>
  new NextRequest(new URL(path, 'https://gsb-os.example'), { headers: cookie ? { cookie } : {} });

test('public pages pass through with a CSP whose nonce Next.js can read', () => {
  const res = proxy(request('/sign-in'));
  assert.equal(res.headers.get('location'), null);
  const csp = res.headers.get('content-security-policy') ?? '';
  const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
  assert.ok(nonce);
  // NextResponse.next() passes changed request headers on as x-middleware-request-*.
  assert.equal(res.headers.get('x-middleware-request-content-security-policy'), csp);
  assert.equal(res.headers.get('x-middleware-request-x-nonce'), nonce);
});

test('each request gets its own nonce', () => {
  const a = proxy(request('/sign-in')).headers.get('content-security-policy');
  const b = proxy(request('/sign-in')).headers.get('content-security-policy');
  assert.notEqual(a, b);
});

test('no session cookie still redirects to sign-in, with the CSP set', () => {
  const res = proxy(request('/events?view=week'));
  assert.equal(res.status, 307);
  assert.equal(res.headers.get('location'), 'https://gsb-os.example/sign-in?next=%2Fevents%3Fview%3Dweek');
  assert.ok(res.headers.get('content-security-policy'));
});

test('no session cookie on / goes to the public landing page, not sign-in', () => {
  const res = proxy(request('/'));
  assert.equal(res.status, 307);
  assert.equal(res.headers.get('location'), 'https://gsb-os.example/about');
  assert.ok(res.headers.get('content-security-policy'));
  assert.equal(proxy(request('/', 'gsb_session=x')).headers.get('location'), null);
});

test('a session cookie or a cron route passes through', () => {
  assert.equal(proxy(request('/events', 'gsb_session=x')).headers.get('location'), null);
  assert.equal(proxy(request('/api/cron/import-events')).headers.get('location'), null);
});

test('next.config.mjs hides X-Powered-By and sends the static headers on every route', async () => {
  assert.equal(nextConfig.poweredByHeader, false);
  const rules = (await nextConfig.headers?.()) ?? [];
  const all = rules.find((r) => r.source === '/:path*');
  const headers = Object.fromEntries((all?.headers ?? []).map((h) => [h.key, h.value]));
  assert.deepEqual(headers, {
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Content-Type-Options': 'nosniff',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  });
});
