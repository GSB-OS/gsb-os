// Per-user limits on Events actions, so one account (or a script using it)
// can't flood the database or other students' feeds. Counted in Postgres,
// so they hold across every server instance.
//
// - Creating events: at most createPerDay in any rolling 24 hours, counted
//   from the events the user created (the events table already records
//   created_by and created_at, so no extra table). Applies to admins too.
// - Sign-up and leave: at most signupsPerHour requests (both kinds together)
//   in any rolling hour, logged in event_actions
//   (db/migrations/events/003_event_actions.sql). Leaving deletes the
//   sign-up row, so it can't be counted from event_signups. Every request
//   that gets past the check counts, whatever its outcome, because each one
//   locks the event row. The daily cron deletes rows older than a day.

import type { Db } from './foundation.ts';

export const ACTION_LIMITS = Object.freeze({
  /** Events one user can create in any 24 hours. */
  createPerDay: 10,
  /** Sign-up and leave requests one user can make in any hour, together. */
  signupsPerHour: 30,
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

export type EventAction = 'sign_up' | 'leave';

/**
 * Sign-up and leave: takes the user's limit lock, checks the last hour, and
 * if there's room logs this request. Call first inside the sign-up or leave
 * transaction, so two clicks at once can't both get the last slot and the
 * log entry rolls back with a failed request.
 *
 * @returns ok, or when the oldest counted request leaves the window
 */
export async function takeActionSlot(
  tx: Db,
  userId: number,
  action: EventAction,
  { now, limit = ACTION_LIMITS.signupsPerHour }: { now: Date; limit?: number },
): Promise<{ ok: true } | { ok: false; retryAt: Date }> {
  await tx.query("select pg_advisory_xact_lock(hashtext('events:signup'), $1)", [userId]);
  const rows = await tx.query<{ created_at: Date | string }>(
    `select created_at from event_actions
      where user_id = $1 and created_at > $2
      order by created_at`,
    [userId, new Date(now.getTime() - HOUR_MS)],
  );
  if (rows.length >= limit) {
    const freesUp = new Date(rows[rows.length - limit].created_at);
    return { ok: false, retryAt: new Date(freesUp.getTime() + HOUR_MS) };
  }
  await tx.query('insert into event_actions (user_id, action, created_at) values ($1, $2, $3)', [userId, action, now]);
  return { ok: true };
}

/** Deletes sign-up and leave log rows older than a day. Run by the daily cron. */
export async function pruneEventActions(db: Db, { now }: { now: Date }): Promise<number> {
  const rows = await db.query<{ id: number }>('delete from event_actions where created_at < $1 returning id', [
    new Date(now.getTime() - DAY_MS),
  ]);
  return rows.length;
}
