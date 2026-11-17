// Small helpers for Marketplace route handlers and actions.

/**
 * Whether a request that changes data came from this site (security audit
 * SA-27). Server actions get Next.js's own Origin check; route handlers don't,
 * so POST and DELETE handlers call this. Like Next's check, it compares the
 * Origin header with the Host the request was sent to (X-Forwarded-Host
 * behind Vercel's proxy). A page on another site can't set either header.
 * Browsers always send Origin on these requests, so a missing one is refused.
 */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return false;
  }
  const hosts = [request.headers.get('x-forwarded-host'), request.headers.get('host')]
    .flatMap((h) => (h ? h.split(',') : []))
    .map((h) => h.trim().toLowerCase());
  return hosts.includes(originHost.toLowerCase());
}

/**
 * Log an unexpected error without its details (security audit SA-26).
 * Database errors can carry the failing row, which may hold a student's
 * email, in `detail`; only the code and message are logged.
 */
export function logError(context: string, e: unknown): void {
  const err = e as { code?: unknown; message?: unknown } | null;
  const code = typeof err?.code === 'string' ? ` [${err.code}]` : '';
  const message = typeof err?.message === 'string' ? err.message : 'unknown error';
  console.error(`${context}${code}: ${message}`);
}
