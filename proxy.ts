// Sends anyone without a session cookie to the sign-in page (Next.js 16
// "proxy", formerly middleware). This is only a quick cookie check, as the
// Next.js auth guide recommends: pages still call currentUser() or
// requireUser() from lib/auth, which check the session in the database.
// Cron routes (/api/cron/) skip it and check CRON_SECRET themselves.

import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, isPublicPath, skipsSessionCheck } from './lib/auth/cookie.ts';

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (isPublicPath(pathname) || skipsSessionCheck(pathname) || request.cookies.has(SESSION_COOKIE)) return NextResponse.next();
  const url = new URL('/sign-in', request.url);
  if (pathname !== '/') url.searchParams.set('next', pathname + search);
  return NextResponse.redirect(url);
}

export const config = {
  // Everything except Next.js's own files and static images.
  matcher: ['/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
};
