'use server';
// Server actions behind the test sign-in, sign-out and delete-account forms.
// Students sign in with Google: that's app/auth/, not here. This file handles
// the cookie and the redirects.
// Next.js checks that server action requests come from this site.

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getDb } from '../db/db.ts';
import { SESSION_COOKIE, safeNextPath } from './cookie.ts';
import { clientIp } from './rate-limit.ts';
import { createSession, deleteSession, findSessionUser, isRecentSession, revokeUserSessions } from './session.ts';
import { deleteAccount } from './delete-account.ts';
import { currentUser } from './index.ts';
import { signInTestUser } from './test-sign-in.ts';

/** What a form shows after a failed submit. Never includes the password. */
export type AuthFormState = { formError?: string; values?: { email?: string } };

const text = (v: FormDataEntryValue | null) => (typeof v === 'string' ? v : '');

/** The client's IP address for the attempt limits (see clientIp for the Vercel assumption). */
async function requestIp(): Promise<string | null> {
  return clientIp((await headers()).get('x-forwarded-for'));
}

async function startSession(userId: number) {
  const { token, expiresAt } = await createSession(await getDb(), userId);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires: expiresAt,
  });
  revalidatePath('/', 'layout');
}

/** The test users' sign-in (/sign-in/test). Refuses everyone in production: see test-sign-in.ts. */
export async function testSignInAction(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const values = { email: text(form.get('email')) };
  let result;
  try {
    result = await signInTestUser(await getDb(), { email: values.email, password: text(form.get('password')) }, { ip: await requestIp() });
    if (result.ok) await startSession(result.user.id);
  } catch (e) {
    console.error('Sign-in failed:', e);
    return { values, formError: "We couldn't sign you in. Try again in a minute." };
  }
  if (!result.ok) return { values, formError: result.formError };
  redirect(safeNextPath(form.get('next')));
}

export async function signOutAction(): Promise<void> {
  const jar = await cookies();
  try {
    await deleteSession(await getDb(), jar.get(SESSION_COOKIE)?.value);
  } catch (e) {
    // The cookie is still cleared below, so the browser is signed out.
    console.error('Deleting the session failed:', e);
  }
  jar.delete(SESSION_COOKIE);
  revalidatePath('/', 'layout');
  redirect('/sign-in');
}

/**
 * Ends every session the signed-in student has, on every device, including
 * this one, then signs this browser out.
 */
export async function signOutEverywhereAction(): Promise<void> {
  const jar = await cookies();
  try {
    const db = await getDb();
    const user = await findSessionUser(db, jar.get(SESSION_COOKIE)?.value);
    if (user) await revokeUserSessions(db, user.id);
  } catch (e) {
    // The cookie is still cleared below, so at least this browser is signed out.
    console.error('Ending all sessions failed:', e);
  }
  jar.delete(SESSION_COOKIE);
  revalidatePath('/', 'layout');
  redirect('/sign-in');
}

/** What the delete-account form shows after a failed submit. */
export type DeleteAccountState = { formError?: string };

/**
 * Deletes the signed-in student's account, if they signed in during the last
 * 10 minutes, then signs them out. See delete-account.ts for what's removed.
 */
export async function deleteAccountAction(_prev: DeleteAccountState, _form: FormData): Promise<DeleteAccountState> {
  const user = await currentUser();
  if (!user) redirect('/sign-in?next=/account/delete');
  try {
    const db = await getDb();
    if (!(await isRecentSession(db, (await cookies()).get(SESSION_COOKIE)?.value))) {
      return { formError: 'It has been more than 10 minutes since you signed in. Reload this page to sign in again.' };
    }
    await deleteAccount(db, user.id);
  } catch (e) {
    // Code and message only: never the database detail (SA-26).
    console.error('Account deletion failed:', (e as { code?: string }).code, (e as Error).message);
    return { formError: "We couldn't delete your account. Nothing was removed from the database. Try again in a minute." };
  }
  (await cookies()).delete(SESSION_COOKIE);
  revalidatePath('/', 'layout');
  redirect('/sign-in?deleted=1');
}
