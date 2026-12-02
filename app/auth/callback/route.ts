// GET /auth/callback: Google's answer. Checks it, then starts a session.
// Every failure goes back to the sign-in page with a short code, never with
// anything Google or the browser sent.

import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE } from '@/lib/auth/cookie.ts';
import { OAUTH_COOKIE, decodeAttempt, finishSignIn, googleConfig, type GoogleProblem } from '@/lib/auth/google.ts';
import { accountForGoogle } from '@/lib/auth/google-account.ts';
import { createSession } from '@/lib/auth/session.ts';
import { getDb } from '@/lib/db/db.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Redirects within this site, and uses the attempt's cookie up. */
function go(location: string): NextResponse {
  const response = new NextResponse(null, { status: 303, headers: { Location: location, 'Cache-Control': 'no-store' } });
  response.cookies.set(OAUTH_COOKIE, '', { path: '/auth', maxAge: 0 });
  return response;
}

const problem = (code: GoogleProblem) => go(`/sign-in?google=${code}`);

export async function GET(request: NextRequest) {
  const config = googleConfig(process.env, `http://${request.headers.get('host') ?? ''}`);
  if (!config) return problem('unavailable');
  const attempt = decodeAttempt(request.cookies.get(OAUTH_COOKIE)?.value);
  const result = await finishSignIn(config, attempt, request.nextUrl.searchParams);
  if (!result.ok) return problem(result.problem);

  try {
    const db = await getDb();
    const user = await accountForGoogle(db, result.identity);
    const { token, expiresAt } = await createSession(db, user.id);
    const response = go(result.next);
    response.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      expires: expiresAt,
    });
    return response;
  } catch (e) {
    // Code and message only: never the database detail (SA-26).
    console.error('Google sign-in failed:', (e as { code?: string }).code, (e as Error).message);
    return problem('unavailable');
  }
}
