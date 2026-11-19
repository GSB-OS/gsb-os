// Sign-up and sign-in rules. No Next.js here: the server actions in
// actions.ts call these and handle cookies, redirects and sending email, and
// the tests call them directly with PGlite and a fake fetch.
//
// Copy follows design-system/voice-and-writing.md (Errors table).

import type { Db } from '../db/db.ts';
import type { User } from '../types.ts';
import { canonicalEmail, isStanfordEmail, localPartProblem, normalizeEmail } from './email.ts';
import { dummyHash, hashPassword, verifyPassword } from './password.ts';
import { NAME_MAX, PASSWORD_MAX } from './limits.ts';
import { LIMITS, clearLimit, hitLimits, tooManyAttempts } from './rate-limit.ts';
import { screenPassword } from './screen.ts';
import { alreadyRegisteredMail, appBaseUrl, mailProblem, verificationMail, type Mail, type MailEnv } from './mailer.ts';
import { VERIFY_TTL_MINUTES, issueVerificationToken, verifyLink } from './verification.ts';
import { findUserByEmail, insertUser, updateUserName } from '../db/users.ts';

export { NAME_MAX, PASSWORD_MAX };

export const MESSAGES = {
  nameMissing: 'Enter your name.',
  nameTooLong: `Use ${NAME_MAX} characters or fewer.`,
  emailMissing: 'Enter your Stanford email.',
  emailNotStanford: 'Use your @stanford.edu email address.',
  emailPlus: 'Use your Stanford email without the + part, like name@stanford.edu.',
  emailCharacters: 'Use only letters, numbers, dots, hyphens, and underscores before the @.',
  passwordMissing: 'Enter a password.',
  passwordTooLong: `Use ${PASSWORD_MAX} characters or fewer.`,
  passwordWeak: 'Choose a longer password. Try a short phrase of 3 or 4 words.',
  passwordPwned: 'This password has appeared in a data breach. Choose a different one.',
  screenUnavailable: "We couldn't check your password right now. Try again in a minute.",
  mailUnavailable: "We can't send email right now, so sign-up is paused. Try again later.",
  signInFailed: "That email and password don't match. Try again.",
} as const;

export type SignUpField = 'name' | 'email' | 'password';

/**
 * A sign-up that passed the checks. It looks the same whether or not the
 * email already had an account (#50): `email` is where the page says to look,
 * and `mail` is what to send there, which only that inbox sees. It's null
 * only when two sign-ups for the same new address raced; the other one sends.
 */
export type SignUpResult =
  | { ok: true; email: string; mail: Mail | null }
  | { ok: false; fieldErrors: Partial<Record<SignUpField, string>>; formError?: string };

export type SignInResult = { ok: true; user: User } | { ok: false; formError: string };

type Fetch = typeof globalThis.fetch;

/** Where the request came from and when, for the attempt limits. */
type AttemptContext = { ip?: string | null; now?: Date };

/** The email field's problem, the same for sign-up and "Send the link again". */
function emailError(typed: string): string | undefined {
  if (!typed) return MESSAGES.emailMissing;
  if (!isStanfordEmail(typed)) return MESSAGES.emailNotStanford;
  if (localPartProblem(typed) === 'plus') return MESSAGES.emailPlus;
  if (localPartProblem(typed)) return MESSAGES.emailCharacters;
  return undefined;
}

/** The base URL for links in email, or null (and a log line) if email can't be sent. */
function mailBase(env: MailEnv): string | null {
  const problem = mailProblem(env);
  const base = appBaseUrl(env);
  if (problem || !base) {
    console.error('Sign-up email is not set up:', problem);
    return null;
  }
  return base;
}

/**
 * Checks the form, screens the password and starts a student account that
 * can't be used until the student opens the link we email them (#42). Every
 * new account is a student; roles are changed by an admin.
 *
 * The answer never says whether the email already has an account (#50):
 * - no account: one is created, unverified, and `mail` is a verification link;
 * - an unverified account (an earlier sign-up nobody finished): its name and
 *   password are replaced with these, and `mail` is a new link. A link only
 *   works with the account's current password, so whoever owns the inbox
 *   ends up with their own;
 * - a verified account: nothing changes, and `mail` tells its owner they
 *   already have an account, with a sign-in link.
 * The password is screened and hashed in every case, so the page and its
 * timing look the same. The caller sends `mail` after answering.
 *
 * Attempts that get past the form checks count against the sign-up limits
 * for the IP address and the email, before the email lookup and the Pwned
 * Passwords call, so a flood can't use the site to hammer that API or to
 * flood an inbox.
 */
export async function signUp(
  db: Db,
  input: { name: unknown; email: unknown; password: unknown },
  { fetch, ip, now = new Date(), env = process.env }: { fetch?: Fetch; env?: MailEnv } & AttemptContext = {},
): Promise<SignUpResult> {
  const name = typeof input.name === 'string' ? input.name.trim().replace(/\s+/g, ' ') : '';
  const typed = typeof input.email === 'string' ? normalizeEmail(input.email) : '';
  const password = typeof input.password === 'string' ? input.password : '';

  const fieldErrors: Partial<Record<SignUpField, string>> = {};
  if (!name) fieldErrors.name = MESSAGES.nameMissing;
  else if (name.length > NAME_MAX) fieldErrors.name = MESSAGES.nameTooLong;
  const badEmail = emailError(typed);
  if (badEmail) fieldErrors.email = badEmail;
  if (!password) fieldErrors.password = MESSAGES.passwordMissing;
  else if (password.length > PASSWORD_MAX) fieldErrors.password = MESSAGES.passwordTooLong;
  if (Object.keys(fieldErrors).length) return { ok: false, fieldErrors };

  const email = canonicalEmail(typed);
  const retryAt = await hitLimits(db, [[LIMITS.signUpIp, ip], [LIMITS.signUpEmail, email]], { now });
  if (retryAt) return { ok: false, fieldErrors: {}, formError: tooManyAttempts(retryAt, now) };

  // Fail closed: without a way to send the link, nobody could finish.
  const baseUrl = mailBase(env);
  if (!baseUrl) return { ok: false, fieldErrors: {}, formError: MESSAGES.mailUnavailable };

  // Screened before the lookup, so a weak or leaked password gets the same
  // answer whether or not the email has an account.
  const screen = await screenPassword(password, {
    userInputs: [email, typed, email.split('@')[0], ...name.split(' ')],
    fetch,
  });
  if (!screen.ok) {
    if (screen.reason === 'weak') return { ok: false, fieldErrors: { password: MESSAGES.passwordWeak } };
    if (screen.reason === 'pwned') return { ok: false, fieldErrors: { password: MESSAGES.passwordPwned } };
    return { ok: false, fieldErrors: {}, formError: MESSAGES.screenUnavailable };
  }
  const passwordHash = await hashPassword(password);

  // findUserByEmail checks both forms of the address, so an older account
  // hashed from name@gsb.stanford.edu also counts.
  const existing = await findUserByEmail(db, email);
  if (existing?.emailVerified) {
    return { ok: true, email, mail: alreadyRegisteredMail(existing.email, `${baseUrl}/sign-in`) };
  }

  let userId: number;
  if (existing) {
    await db.query('update users set password_hash = $2 where id = $1 and email_verified_at is null', [existing.id, passwordHash]);
    await updateUserName(db, existing.id, name);
    userId = existing.id;
  } else {
    try {
      userId = (await insertUser(db, { email, name, role: 'student', passwordHash })).id;
    } catch (e) {
      // 23505 is Postgres's unique_violation: someone signed up with this
      // email between the lookup and the insert. That sign-up sends the email.
      if ((e as { code?: string }).code === '23505') return { ok: true, email, mail: null };
      throw e;
    }
  }
  const token = await issueVerificationToken(db, userId, { now });
  return { ok: true, email, mail: verificationMail(existing?.email ?? email, verifyLink(baseUrl, token), VERIFY_TTL_MINUTES) };
}

export type ResendResult =
  | { ok: true; email: string; mail: Mail | null }
  | { ok: false; fieldErrors: { email?: string }; formError?: string };

/**
 * "Send the link again". The page answers the same way for any Stanford
 * address:
 * - an unverified account gets a new link (older ones keep working until
 *   they expire);
 * - a verified account gets the "you already have an account" note;
 * - an address with no account gets nothing (`mail` is null).
 * Counts against its own limits per IP address and per email first.
 */
export async function resendVerification(
  db: Db,
  input: { email: unknown },
  { ip, now = new Date(), env = process.env }: { env?: MailEnv } & AttemptContext = {},
): Promise<ResendResult> {
  const typed = typeof input.email === 'string' ? normalizeEmail(input.email) : '';
  const badEmail = emailError(typed);
  if (badEmail) return { ok: false, fieldErrors: { email: badEmail } };

  const email = canonicalEmail(typed);
  const retryAt = await hitLimits(db, [[LIMITS.resendIp, ip], [LIMITS.resendEmail, email]], { now });
  if (retryAt) return { ok: false, fieldErrors: {}, formError: tooManyAttempts(retryAt, now) };

  const baseUrl = mailBase(env);
  if (!baseUrl) return { ok: false, fieldErrors: {}, formError: MESSAGES.mailUnavailable };

  const existing = await findUserByEmail(db, email);
  if (!existing) return { ok: true, email, mail: null };
  if (existing.emailVerified) return { ok: true, email, mail: alreadyRegisteredMail(existing.email, `${baseUrl}/sign-in`) };
  const token = await issueVerificationToken(db, existing.id, { now });
  return { ok: true, email, mail: verificationMail(existing.email, verifyLink(baseUrl, token), VERIFY_TTL_MINUTES) };
}

/**
 * Checks an email and password. Takes the same time whether or not the email
 * has an account. An account whose email isn't verified yet (#42) can't sign
 * in, and gets the same answer as a wrong password.
 *
 * Every attempt counts against the IP address's sign-in limit, and against
 * the email's, before the password is checked, so a flood of guesses stops
 * at the limit instead of running argon2 for each one. A successful sign-in
 * clears the email's count.
 */
export async function signIn(
  db: Db,
  input: { email: unknown; password: unknown },
  { ip, now = new Date() }: AttemptContext = {},
): Promise<SignInResult> {
  const failed = { ok: false, formError: MESSAGES.signInFailed } as const;
  const typed = typeof input.email === 'string' ? normalizeEmail(input.email) : '';
  const email = canonicalEmail(typed);

  const retryAt = await hitLimits(db, [[LIMITS.signInIp, ip], [LIMITS.signInEmail, email]], { now });
  if (retryAt) return { ok: false, formError: tooManyAttempts(retryAt, now) };

  if (!typed || typeof input.password !== 'string' || input.password.length > PASSWORD_MAX) return failed;
  // Looks up the canonical address first, then the @gsb.stanford.edu form, so
  // an account hashed from the address as typed before canonicalEmail existed
  // can still sign in with either form.
  const row = await findUserByEmail(db, typed);
  const ok = await verifyPassword(input.password, row?.passwordHash ?? (await dummyHash()));
  if (!row || !row.passwordHash || !ok || !row.emailVerified) return failed;
  await clearLimit(db, LIMITS.signInEmail, email);
  return { ok: true, user: { id: row.id, email: row.email, name: row.name, role: row.role } };
}
