// Per-user limits on Events actions, so one account (or a script using it)
// can't flood the database or other students' feeds. Counted in Postgres,
// so they hold across every server instance.
//
// - Creating events: at most createPerDay in any rolling 24 hours, counted
//   from the events the user created (the events table already records
//   created_by and created_at, so no extra table). Applies to admins too.
// - Sign-up and leave: not limited yet. Leaving deletes the sign-up row, so
//   counting needs a table of its own (a shared migration; see
//   docs/modules/events-accessibility.md, "Cost controls").

import type { Db } from './foundation.ts';

export const ACTION_LIMITS = Object.freeze({
  /** Events one user can create in any 24 hours. */
  createPerDay: 10,
});

const DAY_MS = 24 * 60 * 60 * 1000;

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
