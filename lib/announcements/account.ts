// Announcements' part of deleting an account (CLAUDE.md hard rule 5). The
// foundation's account deletion calls this inside the transaction that
// deletes the user, before the delete, as it does for Academics'
// deleteAcademicsDataForUser() and Events' releaseAccountSignups().
//
// It removes every group the student follows. The `on delete cascade` from
// group_followers to users would do the same when the user row goes. Calling
// this makes the step explicit and returns the count for the deletion's log.
//
// Announcements the student posted are kept. An announcement belongs to its
// group, and the group's members still need it (a deadline, a changed venue)
// after the person who typed it leaves. When the user row is deleted, the
// foreign key sets author_id to null, so nothing points back to the deleted
// account and the page no longer shows a name. Rule 5 lists listings,
// reviews, sign-ups and rides, which are personal. Group announcements are
// group content, the same way Events keeps the events a deleted organizer
// created. Admins can still remove any of them.
//
// It runs inside the caller's transaction and never commits on its own. If the
// account deletion fails, nothing here happens either.

import type { Db } from './foundation.ts';

export async function deleteAnnouncementsDataForUser(
  tx: Db,
  userId: number,
): Promise<{ follows: number; announcementsKept: number }> {
  const follows = await tx.query('delete from group_followers where user_id = $1 returning group_id', [userId]);
  const [{ n }] = await tx.query<{ n: number }>('select count(*)::int as n from announcements where author_id = $1', [
    userId,
  ]);
  return { follows: follows.length, announcementsKept: n };
}
