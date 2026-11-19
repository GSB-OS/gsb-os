// Limits on sign-in, sign-up and sign-up email attempts (issues #43, #42),
// kept in Postgres so they hold across every serverless instance. The numbers come from
// COST-CONTROLS.md. Each limit counts attempts in a fixed window that starts
// with the first attempt. Once the count passes the limit, every attempt is
// refused until the window ends.
//
// Only a keyed hash of the IP address or email is stored
// (auth_limits.key_hash), and rows are deleted soon after their window ends.

import crypto from 'node:crypto';
import net from 'node:net';
import type { Db } from '../db/db.ts';
import { getKeys } from '../crypto/keys.ts';

export type LimitAction =
  | 'sign_in_ip'
  | 'sign_in_email'
  | 'sign_up_ip'
  | 'sign_up_email'
  | 'verify_ip'
  | 'verify_token'
  | 'resend_ip'
  | 'resend_email';
export type Limit = { action: LimitAction; max: number; windowMs: number };

const MINUTE = 60 * 1000;

export const LIMITS = {
  /** Every sign-in attempt from one IP address. */
  signInIp: { action: 'sign_in_ip', max: 10, windowMs: 15 * MINUTE },
  /** Sign-in attempts for one email. A successful sign-in clears it. */
  signInEmail: { action: 'sign_in_email', max: 5, windowMs: 15 * MINUTE },
  /**
   * Sign-up attempts from one IP address that get past the form checks.
   * Each one can call the Pwned Passwords API, so this also caps those calls.
   */
  signUpIp: { action: 'sign_up_ip', max: 5, windowMs: 60 * MINUTE },
  /** Sign-up attempts for one email that get past the form checks. */
  signUpEmail: { action: 'sign_up_email', max: 5, windowMs: 60 * MINUTE },
  /** Tries at finishing sign-up from a verification link, from one IP address (#42). */
  verifyIp: { action: 'verify_ip', max: 10, windowMs: 15 * MINUTE },
  /** Tries at one verification link, so its password can't be guessed at length. */
  verifyToken: { action: 'verify_token', max: 5, windowMs: 15 * MINUTE },
  /** "Send the link again" from one IP address. Each one can send an email. */
  resendIp: { action: 'resend_ip', max: 5, windowMs: 60 * MINUTE },
  /** "Send the link again" for one email, so nobody can flood an inbox. */
  resendEmail: { action: 'resend_email', max: 3, windowMs: 60 * MINUTE },
} as const satisfies Record<string, Limit>;

const LONGEST_WINDOW_MS = Math.max(...Object.values(LIMITS).map((l) => l.windowMs));

/**
 * What auth_limits stores for an IP address or email: an HMAC-SHA256 with
 * EMAIL_INDEX_KEY, the key behind users.email_hash. A plain SHA-256 of an
 * email or an IPv4 address could be reversed by hashing every likely value.
 * The "auth_limits|" prefix keeps these hashes different from
 * users.email_hash, so the two tables can't be joined on them.
 */
export const limitKey = (value: string) =>
  crypto.createHmac('sha256', getKeys().emailIndex).update(`auth_limits|${value}`, 'utf8').digest('hex');

/**
 * Counts one attempt against `limit` for `value` (an IP address or an
 * email). Returns null if the attempt is allowed, or the time the window
 * ends if it's over the limit. Also deletes rows whose window ended long ago.
 */
export async function hitLimit(
  db: Db,
  limit: Limit,
  value: string,
  { now = new Date() }: { now?: Date } = {},
): Promise<Date | null> {
  await db.query('delete from auth_limits where window_start <= $1', [new Date(now.getTime() - LONGEST_WINDOW_MS)]);
  // One statement, so two attempts at the same moment can't both read the
  // old count. A window that has ended starts again at 1.
  const [row] = await db.query<{ window_start: Date; count: number }>(
    `insert into auth_limits (action, key_hash, window_start, count) values ($1, $2, $3, 1)
     on conflict (action, key_hash) do update set
       count = case when auth_limits.window_start <= $4 then 1 else auth_limits.count + 1 end,
       window_start = case when auth_limits.window_start <= $4 then excluded.window_start else auth_limits.window_start end
     returning window_start, count`,
    [limit.action, limitKey(value), now, new Date(now.getTime() - limit.windowMs)],
  );
  if (row.count <= limit.max) return null;
  return new Date(new Date(row.window_start).getTime() + limit.windowMs);
}

/** Forgets the attempts counted for `value`, e.g. after a successful sign-in. */
export async function clearLimit(db: Db, limit: Limit, value: string): Promise<void> {
  await db.query('delete from auth_limits where action = $1 and key_hash = $2', [limit.action, limitKey(value)]);
}

/**
 * Counts one attempt against each limit in turn, skipping any whose value is
 * missing. Stops at the first one that's over and returns when to try again,
 * or null if every limit allows the attempt.
 */
export async function hitLimits(
  db: Db,
  checks: [Limit, string | null | undefined][],
  { now = new Date() }: { now?: Date } = {},
): Promise<Date | null> {
  for (const [limit, value] of checks) {
    if (!value) continue;
    const retryAt = await hitLimit(db, limit, value, { now });
    if (retryAt) return retryAt;
  }
  return null;
}

/**
 * The client's IP address from the x-forwarded-for header, or null.
 *
 * This assumes the app runs on Vercel. Vercel's edge replaces any
 * x-forwarded-for the client sends with the address it saw, so the first
 * entry is the real client and can't be forged. Behind another proxy that
 * appends to the header instead, the first entry would be whatever the
 * client sent, and these limits would need a different source. Without the
 * header (local dev), the per-IP limits are skipped and the per-email ones
 * still apply.
 */
export function clientIp(forwardedFor: string | null | undefined): string | null {
  const first = forwardedFor?.split(',')[0]?.trim().toLowerCase();
  return first && net.isIP(first) ? first : null;
}

/** "Too many attempts. Try again in 12 minutes." (voice-and-writing.md: say how to fix it) */
export function tooManyAttempts(retryAt: Date, now: Date = new Date()): string {
  const minutes = Math.max(1, Math.ceil((retryAt.getTime() - now.getTime()) / MINUTE));
  const hours = Math.ceil(minutes / 60);
  const wait =
    minutes < 60 ? `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}` : `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  return `Too many attempts. Try again in ${wait}.`;
}
