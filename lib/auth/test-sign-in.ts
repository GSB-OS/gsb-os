// Password sign-in for the seeded test users, outside production only.
//
// Students sign in with Google and nothing else. The test users aren't real
// Google accounts, and preview addresses can't be registered with Google, so
// local development, the end-to-end tests and previews need another way in.

import type { Db } from '../db/db.ts';
import { signIn, MESSAGES, type SignInResult } from './accounts.ts';

/**
 * True in local development and on previews, never in production. Anything
 * that isn't clearly one of those counts as production.
 */
export function testSignInAllowed(env: Record<string, string | undefined> = process.env): boolean {
  if (env.VERCEL || env.VERCEL_ENV) return env.VERCEL_ENV === 'preview' || env.VERCEL_ENV === 'development';
  return env.NODE_ENV === 'development' || env.NODE_ENV === 'test';
}

/** Signs in a test user the seed script created. Nobody else, even with the right password. */
export async function signInTestUser(
  db: Db,
  input: { email: unknown; password: unknown },
  { env = process.env, ...context }: { env?: Record<string, string | undefined>; ip?: string | null; now?: Date } = {},
): Promise<SignInResult> {
  const failed = { ok: false, formError: MESSAGES.signInFailed } as const;
  if (!testSignInAllowed(env)) return failed;
  const result = await signIn(db, input, context);
  if (!result.ok) return result;
  const [row] = await db.query<{ seeded: boolean }>('select seeded from users where id = $1', [result.user.id]);
  return row?.seeded ? result : failed;
}
