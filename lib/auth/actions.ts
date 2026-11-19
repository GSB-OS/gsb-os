'use server';
// Server actions behind the sign-up, sign-in and sign-out forms. The rules
// live in accounts.ts; this file handles the cookie and the redirects.
// Next.js checks that server action requests come from this site.

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { getDb } from '../db/db.ts';
import { resendVerification, signIn, signUp, type SignUpField } from './accounts.ts';
import { sendMail, type Mail } from './mailer.ts';
import { completeVerification, type LinkState } from './verification.ts';
import { SESSION_COOKIE, safeNextPath } from './cookie.ts';
import { clientIp } from './rate-limit.ts';
import { createSession, deleteSession, findSessionUser, revokeUserSessions } from './session.ts';
import { checkPassword, deleteAccount } from './delete-account.ts';
import { currentUser } from './index.ts';

/** What a form shows after a failed submit. Never includes the password. */
export type AuthFormState = {
  fieldErrors?: Partial<Record<SignUpField, string>>;
  formError?: string;
  values?: { name?: string; email?: string };
  /** Set once the form is done: the page says to check this inbox. */
  sentTo?: string;
  /** Set when a verification link turned out to be expired, used or unknown. */
  link?: Exclude<LinkState, 'ok'>;
};

const text = (v: FormDataEntryValue | null) => (typeof v === 'string' ? v : '');

/** The client's IP address for the attempt limits (see clientIp for the Vercel assumption). */
async function requestIp(): Promise<string | null> {
  return clientIp((await headers()).get('x-forwarded-for'));
}

/**
 * Sends the email after the response, so the page answers just as fast
 * whether or not there was an email to send (#50). A failure is only logged:
 * the page already told the student to check their inbox, and "Send the link
 * again" is there if nothing arrives.
 */
function sendLater(mail: Mail | null) {
  if (!mail) return;
  after(async () => {
    try {
      await sendMail(mail);
    } catch (e) {
      console.error('Sending the sign-up email failed:', (e as Error).message);
    }
  });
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

export async function signUpAction(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const values = { name: text(form.get('name')), email: text(form.get('email')) };
  let result;
  try {
    result = await signUp(await getDb(), { ...values, password: text(form.get('password')) }, { ip: await requestIp() });
  } catch (e) {
    console.error('Sign-up failed:', e);
    return { values, formError: "We couldn't create your account. Try again in a minute." };
  }
  if (!result.ok) return { values, fieldErrors: result.fieldErrors, formError: result.formError };
  // No session yet: the student finishes from the link in their email (#42).
  sendLater(result.mail);
  return { sentTo: result.email };
}

/** "Send the link again", from the sign-up confirmation or /verify-email. */
export async function resendVerificationAction(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const values = { email: text(form.get('email')) };
  let result;
  try {
    result = await resendVerification(await getDb(), values, { ip: await requestIp() });
  } catch (e) {
    console.error('Resending the sign-up link failed:', (e as Error).message);
    return { values, formError: "We couldn't send the link. Try again in a minute." };
  }
  if (!result.ok) return { values, fieldErrors: result.fieldErrors, formError: result.formError };
  sendLater(result.mail);
  return { values, sentTo: result.email };
}

/** The form on /verify-email: the link's token and the password, then a session. */
export async function verifyEmailAction(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  let result;
  try {
    const input = { token: form.get('token'), password: text(form.get('password')) };
    result = await completeVerification(await getDb(), input, { ip: await requestIp() });
    if (result.ok) await startSession(result.user.id);
  } catch (e) {
    console.error('Finishing sign-up failed:', (e as Error).message);
    return { formError: "We couldn't finish signing you up. Try again in a minute." };
  }
  if (!result.ok) {
    if ('link' in result) return { link: result.link };
    if ('passwordError' in result) return { fieldErrors: { password: result.passwordError } };
    return { formError: result.formError };
  }
  redirect('/');
}

export async function signInAction(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const values = { email: text(form.get('email')) };
  let result;
  try {
    result = await signIn(await getDb(), { email: values.email, password: text(form.get('password')) }, { ip: await requestIp() });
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
