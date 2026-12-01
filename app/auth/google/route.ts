// GET /auth/google: sends the browser to Google to sign in (lib/auth/google.ts).

import { NextResponse, type NextRequest } from 'next/server';
import { OAUTH_COOKIE, OAUTH_TTL_MS, encodeAttempt, googleConfig, startSignIn } from '@/lib/auth/google.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  // The local dev server binds to 127.0.0.1, so nextUrl can't tell localhost
  // from it: the Host header can, and siteBase only accepts those two.
  const config = googleConfig(process.env, `http://${request.headers.get('host') ?? ''}`);
  if (!config) {
    return new NextResponse(null, { status: 303, headers: { Location: '/sign-in?google=unavailable', 'Cache-Control': 'no-store' } });
  }
  const { attempt, url } = startSignIn(config, request.nextUrl.searchParams.get('next'));
  const response = NextResponse.redirect(url, 303);
  response.headers.set('Cache-Control', 'no-store');
  response.cookies.set(OAUTH_COOKIE, encodeAttempt(attempt), {
    httpOnly: true,
    // Lax, not Strict: Google's redirect back is a visit from another site.
    sameSite: 'lax',
    secure: config.base.startsWith('https:'),
    path: '/auth',
    maxAge: OAUTH_TTL_MS / 1000,
  });
  return response;
}
