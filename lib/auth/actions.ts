'use server';
// Server actions behind the sign-up, sign-in and sign-out forms. The rules
// live in accounts.ts; this file handles the cookie and the redirects.
// Next.js checks that server action requests come from this site.

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getDb } from '../db/db.ts';
import { MESSAGES, signIn, signUp, type SignUpField } from './accounts.ts';
import { SESSION_COOKIE, safeNextPath } from './cookie.ts';
import { createSession, deleteSession } from './session.ts';
import { checkPassword, deleteAccount } from './delete-account.ts';
import { currentUser } from './index.ts';

/** What a form shows after a failed submit. Never includes the password. */
export type AuthFormState = {
  fieldErrors?: Partial<Record<SignUpField, string>>;
  formError?: string;
  values?: { name?: string; email?: string };
};

const text = (v: FormDataEntryValue | null) => (typeof v === 'string' ? v : '');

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

export async function signUpAction(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const values = { name: text(form.get('name')), email: text(form.get('email')) };
  let result;
  try {
    result = await signUp(await getDb(), { ...values, password: text(form.get('password')) });
  } catch (e) {
    console.error('Sign-up failed:', e);
    return { values, formError: "We couldn't create your account. Try again in a minute." };
  }
  if (!result.ok) return { values, fieldErrors: result.fieldErrors, formError: result.formError };
  await startSession(result.user.id);
  redirect('/');
}

export async function signInAction(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const values = { email: text(form.get('email')) };
  let user;
  try {
    user = await signIn(await getDb(), { email: values.email, password: text(form.get('password')) });
    if (user) await startSession(user.id);
  } catch (e) {
    console.error('Sign-in failed:', e);
    return { values, formError: "We couldn't sign you in. Try again in a minute." };
  }
  if (!user) return { values, formError: MESSAGES.signInFailed };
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

/** What the delete-account form shows after a failed submit. */
export type DeleteAccountState = { passwordError?: string; formError?: string };

/**
 * Deletes the signed-in student's account after they enter their password
 * again, then signs them out. See delete-account.ts for what's removed.
 */
export async function deleteAccountAction(_prev: DeleteAccountState, form: FormData): Promise<DeleteAccountState> {
  const user = await currentUser();
  if (!user) redirect('/sign-in?next=/account/delete');
  const password = text(form.get('password'));
  if (!password) return { passwordError: 'Enter your password.' };
  try {
    const db = await getDb();
    if (!(await checkPassword(db, user.id, password))) {
      return { passwordError: "That password doesn't match. Try again." };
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
