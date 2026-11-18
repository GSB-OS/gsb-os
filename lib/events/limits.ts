// Per-user limits on Events actions, so one account (or a script using it)
// can't flood the database or other students' feeds. Counted in Postgres,
// so they hold across every server instance.
//
// - Creating events: at most createPerDay in any rolling 24 hours, counted
//   from the events the user created (the events table already records
//   created_by and created_at, so no extra table). Applies to admins too.
// - Sign-up and leave: at most signupActionsPerHour, together, in any rolling
//   hour (issue #72, SA-33). Leaving deletes the sign-up row, so each one is
//   also written to event_signup_actions (migration events/004). Only actions
//   that change something count: clicking "Sign up" again when already
//   signed up, or a refused action, doesn't. Rows older than the window are
//   deleted as the user makes new ones, so the table stays small.

import type { Db } from './foundation.ts';

export const ACTION_LIMITS = Object.freeze({
  /** Events one user can create in any 24 hours. */
  createPerDay: 10,
  /** Sign-ups and leaves, together, one user can make in any hour. */
  signupActionsPerHour: 30,
});

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/**
 * Whether `userId` may create another event at `now`. Call inside the
 * transaction that inserts it, after lockCreateLimit, so two submits at once
 * can't both get the last slot.
 *
 * @returns ok, or when the oldest of the counted events leaves the window
 */
export async function checkCreateLimit(
  tx: Db,
  userId: number,
  { now, limit = ACTION_LIMITS.createPerDay }: { now: Date; limit?: number },
): Promise<{ ok: true } | { ok: false; retryAt: Date }> {
  const rows = await tx.query<{ created_at: Date | string }>(
    `select created_at from events
      where created_by = $1 and source = 'gsb_os' and created_at > $2
      order by created_at`,
    [userId, new Date(now.getTime() - DAY_MS)],
  );
  if (rows.length < limit) return { ok: true };
  // The next slot opens when enough of them are more than 24 hours old.
  const freesUp = new Date(rows[rows.length - limit].created_at);
  return { ok: false, retryAt: new Date(freesUp.getTime() + DAY_MS) };
}

/** Serializes event creation per user until the transaction ends. */
export async function lockCreateLimit(tx: Db, userId: number): Promise<void> {
  await tx.query("select pg_advisory_xact_lock(hashtext('events:create'), $1)", [userId]);
}

/**
 * Serializes one user's sign-ups and leaves until the transaction ends, so
 * two clicks at once can't both take the last slot. Taken before the event
 * row lock, in every transaction that takes both, so they can't deadlock.
 */
export async function lockSignupLimit(tx: Db, userId: number): Promise<void> {
  await tx.query("select pg_advisory_xact_lock(hashtext('events:signup'), $1)", [userId]);
}

/**
 * Whether `userId` may sign up for or leave another event at `now`. Call
 * inside the transaction, after lockSignupLimit, and only when the action
 * will change something; then call recordSignupAction.
 *
 * @returns ok, or when the oldest of the counted actions leaves the window
 */
export async function checkSignupLimit(
  tx: Db,
  userId: number,
  { now, limit = ACTION_LIMITS.signupActionsPerHour }: { now: Date; limit?: number },
): Promise<{ ok: true } | { ok: false; retryAt: Date }> {
  const rows = await tx.query<{ created_at: Date | string }>(
    `select created_at from event_signup_actions
      where user_id = $1 and created_at > $2
      order by created_at`,
    [userId, new Date(now.getTime() - HOUR_MS)],
  );
  if (rows.length < limit) return { ok: true };
  const freesUp = new Date(rows[rows.length - limit].created_at);
  return { ok: false, retryAt: new Date(freesUp.getTime() + HOUR_MS) };
}

/** Counts one sign-up or leave, and deletes this user's rows that are past the window. */
export async function recordSignupAction(
  tx: Db,
  userId: number,
  action: 'sign_up' | 'leave',
  { now }: { now: Date },
): Promise<void> {
  await tx.query('delete from event_signup_actions where user_id = $1 and created_at <= $2', [
    userId,
    new Date(now.getTime() - HOUR_MS),
  ]);
  await tx.query('insert into event_signup_actions (user_id, action, created_at) values ($1, $2, $3)', [
    userId,
    action,
    now,
  ]);
}
