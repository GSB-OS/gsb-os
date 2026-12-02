// Saved events: the star on event cards and the event page, and the "Saved"
// section of My events (migration events/009). From user test round 2 (Dec 2):
// most events sign up on CareerHub or Partiful, so My events' "Going" was
// nearly always empty; a star lets students keep track of what they care about.
//
// Saving is private: nobody else sees who saved what. Each student can have
// SAVE_LIMITS.perUser upcoming saved events, so a script can't fill the table.

import type { Db, User } from './foundation.ts';

export const SAVE_LIMITS = Object.freeze({ perUser: 300 });

export type SaveResult =
  | { ok: true; saved: boolean }
  | { ok: false; reason: 'not_signed_in' | 'not_found' | 'save_limit' };

/** Stars (`saved` true) or unstars an event for the viewer. Doing it twice changes nothing. */
export async function setSaved(
  db: Db,
  viewer: Pick<User, 'id'> | null,
  eventId: number,
  saved: boolean,
  { now, limit = SAVE_LIMITS.perUser }: { now: Date; limit?: number },
): Promise<SaveResult> {
  if (!viewer) return { ok: false, reason: 'not_signed_in' };
  if (!saved) {
    await db.query('delete from event_saves where user_id = $1 and event_id = $2', [viewer.id, eventId]);
    return { ok: true, saved: false };
  }
  return db.transaction(async (tx): Promise<SaveResult> => {
    // One save at a time per student, so two at once can't both take the last slot.
    await tx.query("select pg_advisory_xact_lock(hashtext('events:save'), $1)", [viewer.id]);
    const [event] = await tx.query<{ id: number }>('select id from events where id = $1', [eventId]);
    if (!event) return { ok: false, reason: 'not_found' };
    const [already] = await tx.query('select 1 from event_saves where user_id = $1 and event_id = $2', [viewer.id, eventId]);
    if (already) return { ok: true, saved: true };
    const [{ n }] = await tx.query<{ n: number }>(
      `select count(*)::int as n from event_saves s join events e on e.id = s.event_id
        where s.user_id = $1 and e.ends_at > $2`,
      [viewer.id, now],
    );
    if (n >= limit) return { ok: false, reason: 'save_limit' };
    await tx.query('insert into event_saves (user_id, event_id) values ($1, $2) on conflict do nothing', [viewer.id, eventId]);
    return { ok: true, saved: true };
  });
}

/** Which of these events the viewer has saved, for the stars on a page of cards. */
export async function savedEventIds(db: Db, userId: number, eventIds: number[]): Promise<Set<number>> {
  if (eventIds.length === 0) return new Set();
  const rows = await db.query<{ event_id: number }>(
    'select event_id from event_saves where user_id = $1 and event_id = any($2)',
    [userId, eventIds],
  );
  return new Set(rows.map((r) => r.event_id));
}
