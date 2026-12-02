// Sends anyone without a session cookie to the sign-in page (Next.js 16
// "proxy", formerly middleware). The site's front door, /, is the exception:
// signed-out visitors land on the public /about page instead. This is only a
// quick cookie check, as the Next.js auth guide recommends: pages still call
// currentUser() or requireUser() from lib/auth, which check the session in
// the database.
// Cron routes (/api/cron/) skip it and check CRON_SECRET themselves.
//
// It also sets the Content-Security-Policy, with a fresh nonce for every
// request (lib/csp.ts). Next.js reads the nonce from the request's
// Content-Security-Policy header and puts it on its own scripts. Server
// components that add a <Script> can read it from the x-nonce header.

import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, isPublicPath, skipsSessionCheck } from './lib/auth/cookie.ts';
import { blobStoreOrigin, contentSecurityPolicy, newNonce } from './lib/csp.ts';

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const nonce = newNonce();
  const csp = contentSecurityPolicy(nonce, {
    dev: process.env.NODE_ENV === 'development',
    https: request.nextUrl.protocol === 'https:',
    blobOrigin: blobStoreOrigin(process.env.BLOB_READ_WRITE_TOKEN),
  });

  let response: NextResponse;
  if (isPublicPath(pathname) || skipsSessionCheck(pathname) || request.cookies.has(SESSION_COOKIE)) {
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set('x-nonce', nonce);
    requestHeaders.set('Content-Security-Policy', csp);
    response = NextResponse.next({ request: { headers: requestHeaders } });
  } else if (pathname === '/') {
    response = NextResponse.redirect(new URL('/about', request.url));
  } else {
    const url = new URL('/sign-in', request.url);
    url.searchParams.set('next', pathname + search);
    response = NextResponse.redirect(url);
  }
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = {
  // Everything except Next.js's own files and static images. Those still get
  // the other security headers from next.config.mjs.
  matcher: ['/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
};
