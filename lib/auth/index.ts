// The signed-in student, for pages and server actions (foundation).
//
// currentUser() is the real access check: proxy.ts only looks at whether a
// session cookie exists, and this checks the session in the database.
//
// next/headers and next/navigation are imported inside the functions, not at
// the top, so plain Node (scripts, tests) can load this file and anything
// that re-exports it, such as lib/events/foundation.ts.

import { cache } from 'react';
import { getDb } from '../db/db.ts';
import type { User } from '../types.ts';
import { SESSION_COOKIE } from './cookie.ts';
import { findSessionUser } from './session.ts';
import { testSignInAllowed } from './test-sign-in.ts';

export type { User, Role } from '../types.ts';

/** The signed-in user, or null. Looked up once per request. */
export const currentUser = cache(async (): Promise<User | null> => {
  const { cookies } = await import('next/headers');
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return findSessionUser(await getDb(), token, { googleOnly: !testSignInAllowed() });
});

/**
 * The signed-in user. Anyone else is sent to the sign-in page, which brings
 * them back to `returnTo` afterwards.
 */
export async function requireUser(returnTo?: string): Promise<User> {
  const user = await currentUser();
  if (user) return user;
  const { redirect } = await import('next/navigation');
  return redirect(returnTo ? `/sign-in?next=${encodeURIComponent(returnTo)}` : '/sign-in');
}
