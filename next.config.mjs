// Security headers for every route (security audit SA-13). The
// Content-Security-Policy needs a fresh nonce per request, so proxy.ts sets
// it (lib/csp.ts). These ones never change, so they're set here, which also
// covers the static files proxy.ts skips.
const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

/** @type {import('next').NextConfig} */
export default {
  // PGlite (the local dev database) loads WebAssembly and data files from its
  // own package folder, so it has to run as a plain Node module, not bundled.
  serverExternalPackages: ['@electric-sql/pglite'],
  // Don't tell every visitor which framework serves the site.
  poweredByHeader: false,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};
