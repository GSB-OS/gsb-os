// Per-user limits on Events actions, so one account (or a script using it)
// can't flood the database or other students' feeds. Counted in Postgres,
// so they hold across every server instance.
//
// - Creating events: at most createPerDay in any rolling 24 hours, counted
//   from the events the user created (the events table already records
//   created_by and created_at, so no extra table). Applies to admins too.
// - Sign-up and leave: at most signupLeavePerHour, together, in any rolling
//   hour (issue #72, SA-33). Leaving deletes the sign-up row, so each attempt
//   is written to event_action_log (migration events/004) instead. Every
//   attempt that gets past the check counts, whatever its outcome, because
//   each one locks the event row. The daily cron deletes rows older than a
//   day (pruneActionLog).

import type { Db } from './foundation.ts';

export const ACTION_LIMITS = Object.freeze({
  /** Events one user can create in any 24 hours. */
  createPerDay: 10,
  /** Sign-ups and leaves, together, one user can do in any hour. */
  signupLeavePerHour: 30,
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

export type SignupLeaveAction = 'signup' | 'leave';

/**
 * Checks and records one sign-up or leave by `userId` at `now`. Call first
 * in the transaction that does it, before the event row is locked, so a
 * refused attempt never touches the event. Takes a per-user lock, counts the
 * user's actions in the last hour, and if they're under the limit logs this
 * one. The log row commits or rolls back with the action, and the lock means
 * two requests at once can't both take the last slot.
 *
 * @returns ok, or when the oldest of the counted actions leaves the window
 */
export async function takeSignupLeaveSlot(
  tx: Db,
  userId: number,
  action: SignupLeaveAction,
  { now, limit = ACTION_LIMITS.signupLeavePerHour }: { now: Date; limit?: number },
): Promise<{ ok: true } | { ok: false; retryAt: Date }> {
  await tx.query("select pg_advisory_xact_lock(hashtext('events:signup_leave'), $1)", [userId]);
  const rows = await tx.query<{ created_at: Date | string }>(
    `select created_at from event_action_log
      where user_id = $1 and created_at > $2
      order by created_at`,
    [userId, new Date(now.getTime() - HOUR_MS)],
  );
  if (rows.length >= limit) {
    // The next slot opens when enough of them are more than an hour old.
    const freesUp = new Date(rows[rows.length - limit].created_at);
    return { ok: false, retryAt: new Date(freesUp.getTime() + HOUR_MS) };
  }
  await tx.query('insert into event_action_log (user_id, action, created_at) values ($1, $2, $3)', [
    userId,
    action,
    now,
  ]);
  return { ok: true };
}

/**
 * Deletes sign-up and leave log rows more than a day old. The limit only
 * looks back an hour. Run by the daily cron (/api/cron/import-events).
 *
 * @returns how many rows were deleted
 */
export async function pruneActionLog(db: Db, { now }: { now: Date }): Promise<number> {
  const rows = await db.query<{ n: number }>(
    `with gone as (delete from event_action_log where created_at < $1 returning 1)
     select count(*)::int as n from gone`,
    [new Date(now.getTime() - DAY_MS)],
  );
  return rows[0]?.n ?? 0;
}
