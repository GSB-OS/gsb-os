// The session cookie's name. Its own file so proxy.ts can import it without
// pulling in the database or crypto code.

export const SESSION_COOKIE = 'gsb_session';

/** Pages anyone can open without signing in. Everything else needs a session. */
export const PUBLIC_PATHS = ['/sign-in', '/sign-in/test', '/sign-up', '/auth/google', '/auth/callback', '/privacy', '/about'] as const;

export function isPublicPath(pathname: string): boolean {
  return (PUBLIC_PATHS as readonly string[]).includes(pathname);
}

/**
 * Paths proxy.ts lets through without a session cookie because they check
 * their own credentials: POST /api/events/share requires
 * "Authorization: Bearer <EVENTS_SHARE_SECRET>", and the Vercel Cron routes under /api/cron/ require
 * "Authorization: Bearer <CRON_SECRET>" and return 401 otherwise. Vercel Cron
 * sends no cookie, so redirecting it to /sign-in would stop the job.
 */
export function skipsSessionCheck(pathname: string): boolean {
  return pathname.startsWith('/api/cron/') || pathname === '/api/events/share';
}

/**
 * Where to go after signing in: the ?next= value if it's a path on this site,
 * otherwise Home. Rejects absolute URLs, protocol-relative ones (//evil.com),
 * backslash tricks (/\evil.com) and anything with control characters, so the
 * sign-in page can't be used to send someone to another site.
 */
export function safeNextPath(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length > 2048) return '/';
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return '/';
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\\]/.test(raw)) return '/';
  const path = raw.split(/[?#]/)[0];
  if (isPublicPath(path)) return '/';
  return raw;
}
