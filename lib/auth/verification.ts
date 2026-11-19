// Proving a student owns their Stanford email (issue #42, SA-02).
//
// Sign-up creates the account unverified and emails a link with a random
// token. Only the token's SHA-256 is stored (email_verification_tokens), as
// for sessions. The link works once and for 30 minutes.
//
// Opening the link only shows a page: the student then enters the password
// they chose at sign-up, and only that POST uses the token, verifies the
// account and starts a session. So:
// - a mail scanner that opens every link can't use the token up, and
// - someone who signed up with a classmate's address first can't take the
//   account over: the classmate's sign-up replaces the password, and the link
//   only works with the password of whoever owns the inbox.
//
// No Next.js here: lib/auth/actions.ts handles the cookie and the redirect.

import crypto from 'node:crypto';
import type { Db } from '../db/db.ts';
import type { User } from '../types.ts';
import { decodeUser, USER_COLUMNS, type UserRow } from '../db/users.ts';
import { dummyHash, verifyPassword } from './password.ts';
import { PASSWORD_MAX } from './limits.ts';
import { LIMITS, hitLimits, tooManyAttempts } from './rate-limit.ts';
import { hashToken } from './session.ts';

export const VERIFY_TTL_MS = 30 * 60 * 1000;
export const VERIFY_TTL_MINUTES = VERIFY_TTL_MS / 60_000;
/** Expired and used links are kept this long (so their page can say why), then deleted. */
const KEEP_OLD_TOKENS_MS = 24 * 60 * 60 * 1000;

/** 32 random bytes in base64url: exactly 43 characters. */
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export const VERIFY_PATH = '/verify-email';

export const verifyLink = (baseUrl: string, token: string) => `${baseUrl}${VERIFY_PATH}?token=${encodeURIComponent(token)}`;

/** Creates a new link for this user and returns its token. Also deletes links that ended over a day ago. */
export async function issueVerificationToken(db: Db, userId: number, { now = new Date() }: { now?: Date } = {}): Promise<string> {
  const token = crypto.randomBytes(32).toString('base64url');
  await db.query('delete from email_verification_tokens where expires_at <= $1', [new Date(now.getTime() - KEEP_OLD_TOKENS_MS)]);
  await db.query('insert into email_verification_tokens (token_hash, user_id, expires_at, created_at) values ($1, $2, $3, $4)', [
    hashToken(token),
    userId,
    new Date(now.getTime() + VERIFY_TTL_MS),
    now,
  ]);
  return token;
}

export type LinkState = 'ok' | 'expired' | 'used' | 'unknown';

type TokenRow = { user_id: number; expires_at: Date; used_at: Date | null; password_hash: string | null };

async function findToken(db: Db, token: unknown): Promise<TokenRow | null> {
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) return null;
  const [row] = await db.query<TokenRow>(
    `select t.user_id, t.expires_at, t.used_at, u.password_hash
       from email_verification_tokens t join users u on u.id = t.user_id
      where t.token_hash = $1`,
    [hashToken(token)],
  );
  return row ?? null;
}

const stateOf = (row: TokenRow | null, now: Date): LinkState =>
  !row ? 'unknown' : row.used_at ? 'used' : new Date(row.expires_at).getTime() <= now.getTime() ? 'expired' : 'ok';

/** Whether a link can still be used. Doesn't use it up: the page calls this on every visit. */
export async function linkState(db: Db, token: unknown, { now = new Date() }: { now?: Date } = {}): Promise<LinkState> {
  return stateOf(await findToken(db, token), now);
}

export const VERIFY_MESSAGES = {
  passwordMissing: 'Enter the password you chose when you signed up.',
  passwordWrong: "That's not the password you chose when you signed up. Try again.",
} as const;

export type VerifyResult =
  | { ok: true; user: User }
  | { ok: false; link: Exclude<LinkState, 'ok'> }
  | { ok: false; passwordError: string }
  | { ok: false; formError: string };

/**
 * Finishes sign-up: checks the link and the password, marks the address as
 * verified, uses the link up and deletes the user's other links. The caller
 * starts the session.
 *
 * Counts against the per-IP and per-link limits first. A wrong password
 * doesn't use the link up, but five wrong tries lock it for 15 minutes.
 */
export async function completeVerification(
  db: Db,
  input: { token: unknown; password: unknown },
  { ip, now = new Date() }: { ip?: string | null; now?: Date } = {},
): Promise<VerifyResult> {
  const token = typeof input.token === 'string' ? input.token : '';
  const retryAt = await hitLimits(db, [[LIMITS.verifyIp, ip], [LIMITS.verifyToken, TOKEN_RE.test(token) ? hashToken(token) : null]], { now });
  if (retryAt) return { ok: false, formError: tooManyAttempts(retryAt, now) };

  const row = await findToken(db, token);
  const state = stateOf(row, now);
  if (state !== 'ok') return { ok: false, link: state };

  const password = typeof input.password === 'string' ? input.password : '';
  if (!password) return { ok: false, passwordError: VERIFY_MESSAGES.passwordMissing };
  const matches = password.length <= PASSWORD_MAX && (await verifyPassword(password, row!.password_hash ?? (await dummyHash())));
  if (!matches || !row!.password_hash) return { ok: false, passwordError: VERIFY_MESSAGES.passwordWrong };

  return db.transaction(async (tx) => {
    // One statement, so two tabs opening the same link can't both use it.
    const used = await tx.query<{ user_id: number }>(
      `update email_verification_tokens set used_at = $2
        where token_hash = $1 and used_at is null and expires_at > $2
        returning user_id`,
      [hashToken(token), now],
    );
    if (used.length === 0) return { ok: false, link: 'used' } as const;
    const userId = used[0].user_id;
    await tx.query('update users set email_verified_at = coalesce(email_verified_at, $2) where id = $1', [userId, now]);
    await tx.query('delete from email_verification_tokens where user_id = $1 and token_hash <> $2', [userId, hashToken(token)]);
    const [user] = await tx.query<UserRow>(`select ${USER_COLUMNS} from users u where u.id = $1`, [userId]);
    return { ok: true, user: decodeUser(user) } as const;
  });
}
