// Sign-up and sign-in rules. No Next.js here: the server actions in
// actions.ts call these and handle cookies and redirects, and the tests call
// them directly with PGlite and a fake fetch.
//
// Copy follows design-system/voice-and-writing.md (Errors table).

import type { Db } from '../db/db.ts';
import type { User } from '../types.ts';
import { isStanfordEmail, normalizeEmail } from './email.ts';
import { dummyHash, hashPassword, verifyPassword } from './password.ts';
import { NAME_MAX, PASSWORD_MAX } from './limits.ts';
import { screenPassword } from './screen.ts';
import { emailExists, findUserByEmail, insertUser } from '../db/users.ts';

export { NAME_MAX, PASSWORD_MAX };

export const MESSAGES = {
  nameMissing: 'Enter your name.',
  nameTooLong: `Use ${NAME_MAX} characters or fewer.`,
  emailMissing: 'Enter your Stanford email.',
  emailNotStanford: 'Use your @stanford.edu email address.',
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

type Fetch = typeof globalThis.fetch;

/**
 * Checks the form, screens the password and creates a student account.
 * Every new account is a student; roles are changed by an admin.
 */
export async function signUp(
  db: Db,
  input: { name: unknown; email: unknown; password: unknown },
  { fetch }: { fetch?: Fetch } = {},
): Promise<SignUpResult> {
  const name = typeof input.name === 'string' ? input.name.trim().replace(/\s+/g, ' ') : '';
  const email = typeof input.email === 'string' ? normalizeEmail(input.email) : '';
  const password = typeof input.password === 'string' ? input.password : '';

  const fieldErrors: Partial<Record<SignUpField, string>> = {};
  if (!name) fieldErrors.name = MESSAGES.nameMissing;
  else if (name.length > NAME_MAX) fieldErrors.name = MESSAGES.nameTooLong;
  if (!email) fieldErrors.email = MESSAGES.emailMissing;
  else if (!isStanfordEmail(email)) fieldErrors.email = MESSAGES.emailNotStanford;
  if (!password) fieldErrors.password = MESSAGES.passwordMissing;
  else if (password.length > PASSWORD_MAX) fieldErrors.password = MESSAGES.passwordTooLong;
  if (Object.keys(fieldErrors).length) return { ok: false, fieldErrors };

  // Checked before screening, so a taken email doesn't cost a breach lookup.
  if (await emailExists(db, email)) return { ok: false, fieldErrors: { email: MESSAGES.emailTaken } };

  const screen = await screenPassword(password, { userInputs: [email, email.split('@')[0], ...name.split(' ')], fetch });
  if (!screen.ok) {
    if (screen.reason === 'weak') return { ok: false, fieldErrors: { password: MESSAGES.passwordWeak } };
    if (screen.reason === 'pwned') return { ok: false, fieldErrors: { password: MESSAGES.passwordPwned } };
    return { ok: false, fieldErrors: {}, formError: MESSAGES.screenUnavailable };
  }

  try {
    const user = await insertUser(db, { email, name, role: 'student', passwordHash: hashPassword(password) });
    return { ok: true, user };
  } catch (e) {
    // 23505 is Postgres's unique_violation: someone signed up with this email
    // between the check above and the insert.
    if ((e as { code?: string }).code === '23505') return { ok: false, fieldErrors: { email: MESSAGES.emailTaken } };
    throw e;
  }
}

/**
 * The user for this email and password, or null. Takes the same time whether
 * or not the email has an account.
 */
export async function signIn(db: Db, input: { email: unknown; password: unknown }): Promise<User | null> {
  if (typeof input.email !== 'string' || typeof input.password !== 'string') return null;
  if (input.password.length > PASSWORD_MAX) return null;
  const row = await findUserByEmail(db, normalizeEmail(input.email));
  const ok = verifyPassword(input.password, row?.passwordHash ?? dummyHash());
  if (!row || !row.passwordHash || !ok) return null;
  return { id: row.id, email: row.email, name: row.name, role: row.role };
}
