// TEMPORARY: replace when the foundation lands.
//
// Stand-in for currentUser() from lib/auth. There is no sign-in yet: in
// development the header's "Pick a test user" switcher stores a test user's
// email in a cookie, and this reads it back (the student when no cookie is
// set). In production it always returns null and the switcher never renders,
// so the stand-in can't be used to pick an identity on a deployed site.

import { getDb, type Db } from './db.ts';
import { DEFAULT_TEST_USER, SWITCHER_USERS, type Role } from './seed-data.ts';

export type User = { id: number; email: string; name: string; role: Role };

export const TEST_USER_COOKIE = 'gsb_test_user';

/** True only in development (`next dev`, scripts, tests). */
export function testUserSwitcherEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV !== 'production';
}

/** The signed-in user, or null. */
export async function currentUser(): Promise<User | null> {
  if (!testUserSwitcherEnabled()) return null;
  // Imported here, not at the top, so plain Node (scripts, tests) can load
  // this file without Next.js's request context.
  const { cookies } = await import('next/headers');
  const email = (await cookies()).get(TEST_USER_COOKIE)?.value;
  return findTestUser(await getDb(), email);
}

/**
 * The switcher user with this email, or the default test student when the
 * email isn't one of the switcher's users. Null in production or before the
 * seed has run.
 */
export async function findTestUser(
  db: Db,
  email: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
): Promise<User | null> {
  if (!testUserSwitcherEnabled(env)) return null;
  const known = SWITCHER_USERS.find((u) => u.email === email) ?? DEFAULT_TEST_USER;
  const rows = await db.query<User>('select id, email, name, role from users where email = $1', [known.email]);
  return rows[0] ?? null;
}
