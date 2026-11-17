// Sign-up and sign-in rules. No Next.js here: the server actions in
// actions.ts call these and handle cookies and redirects, and the tests call
// them directly with PGlite and a fake fetch.
//
// Copy follows design-system/voice-and-writing.md (Errors table).

import type { Db } from '../db/db.ts';
import type { User } from '../types.ts';
import { canonicalEmail, isStanfordEmail, localPartProblem, normalizeEmail } from './email.ts';
import { dummyHash, hashPassword, verifyPassword } from './password.ts';
import { NAME_MAX, PASSWORD_MAX } from './limits.ts';
import { LIMITS, clearLimit, hitLimits, tooManyAttempts } from './rate-limit.ts';
import { screenPassword } from './screen.ts';
import { emailExists, findUserByEmail, insertUser } from '../db/users.ts';

export { NAME_MAX, PASSWORD_MAX };

export const MESSAGES = {
  nameMissing: 'Enter your name.',
  nameTooLong: `Use ${NAME_MAX} characters or fewer.`,
  emailMissing: 'Enter your Stanford email.',
  emailNotStanford: 'Use your @stanford.edu email address.',
  emailPlus: 'Use your Stanford email without the + part, like name@stanford.edu.',
  emailCharacters: 'Use only letters, numbers, dots, hyphens, and underscores before the @.',
  emailTaken: "There's already an account with this email. Sign in instead.",
  passwordMissing: 'Enter a password.',
  passwordTooLong: `Use ${PASSWORD_MAX} characters or fewer.`,
  passwordWeak: 'Choose a longer password. Try a short phrase of 3 or 4 words.',
  passwordPwned: 'This password has appeared in a data breach. Choose a different one.',
  screenUnavailable: "We couldn't check your password right now. Try again in a minute.",
  signInFailed: "That email and password don't match. Try again.",
} as const;

export type SignUpField = 'name' | 'email' | 'password';

export type SignUpResult =
  | { ok: true; user: User }
  | { ok: false; fieldErrors: Partial<Record<SignUpField, string>>; formError?: string };

export type SignInResult = { ok: true; user: User } | { ok: false; formError: string };

type Fetch = typeof globalThis.fetch;

/** Where the request came from and when, for the attempt limits. */
type AttemptContext = { ip?: string | null; now?: Date };

/**
 * Checks the form, screens the password and creates a student account.
 * Every new account is a student; roles are changed by an admin.
 *
 * Attempts that get past the form checks count against the sign-up limits
 * for the IP address and the email, before the email lookup and the Pwned
 * Passwords call, so a flood can't use the site to hammer that API.
 */
export async function signUp(
  db: Db,
  input: { name: unknown; email: unknown; password: unknown },
  { fetch, ip, now = new Date() }: { fetch?: Fetch } & AttemptContext = {},
): Promise<SignUpResult> {
  const name = typeof input.name === 'string' ? input.name.trim().replace(/\s+/g, ' ') : '';
  const typed = typeof input.email === 'string' ? normalizeEmail(input.email) : '';
  const password = typeof input.password === 'string' ? input.password : '';

  const fieldErrors: Partial<Record<SignUpField, string>> = {};
  if (!name) fieldErrors.name = MESSAGES.nameMissing;
  else if (name.length > NAME_MAX) fieldErrors.name = MESSAGES.nameTooLong;
  if (!typed) fieldErrors.email = MESSAGES.emailMissing;
  else if (!isStanfordEmail(typed)) fieldErrors.email = MESSAGES.emailNotStanford;
  else if (localPartProblem(typed) === 'plus') fieldErrors.email = MESSAGES.emailPlus;
  else if (localPartProblem(typed)) fieldErrors.email = MESSAGES.emailCharacters;
  if (!password) fieldErrors.password = MESSAGES.passwordMissing;
  else if (password.length > PASSWORD_MAX) fieldErrors.password = MESSAGES.passwordTooLong;
  if (Object.keys(fieldErrors).length) return { ok: false, fieldErrors };

  const email = canonicalEmail(typed);
  const retryAt = await hitLimits(db, [[LIMITS.signUpIp, ip], [LIMITS.signUpEmail, email]], { now });
  if (retryAt) return { ok: false, fieldErrors: {}, formError: tooManyAttempts(retryAt, now) };

  // Checked before screening, so a taken email doesn't cost a breach lookup.
  // emailExists checks both forms of the address, so an older account hashed
  // from name@gsb.stanford.edu also counts.
  if (await emailExists(db, email)) return { ok: false, fieldErrors: { email: MESSAGES.emailTaken } };

  const screen = await screenPassword(password, {
    userInputs: [email, typed, email.split('@')[0], ...name.split(' ')],
    fetch,
  });
  if (!screen.ok) {
    if (screen.reason === 'weak') return { ok: false, fieldErrors: { password: MESSAGES.passwordWeak } };
    if (screen.reason === 'pwned') return { ok: false, fieldErrors: { password: MESSAGES.passwordPwned } };
    return { ok: false, fieldErrors: {}, formError: MESSAGES.screenUnavailable };
  }

  try {
    const user = await insertUser(db, { email, name, role: 'student', passwordHash: await hashPassword(password) });
    return { ok: true, user };
  } catch (e) {
    // 23505 is Postgres's unique_violation: someone signed up with this email
    // between the check above and the insert.
    if ((e as { code?: string }).code === '23505') return { ok: false, fieldErrors: { email: MESSAGES.emailTaken } };
    throw e;
  }
}

/**
 * Checks an email and password. Takes the same time whether or not the email
 * has an account.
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
  if (!row || !row.passwordHash || !ok) return failed;
  await clearLimit(db, LIMITS.signInEmail, email);
  return { ok: true, user: { id: row.id, email: row.email, name: row.name, role: row.role } };
}
