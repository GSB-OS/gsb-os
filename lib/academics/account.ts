// Academics' part of deleting an account (CLAUDE.md hard rule 5). The
// foundation's account deletion should call this inside the transaction that
// deletes the user, before the delete, as it does for Events'
// releaseAccountSignups() and Marketplace's deleteMarketplaceDataForUser().
//
// It deletes every course review and bidding tip the student wrote. The
// foreign keys (`on delete cascade` from both tables to users) would remove
// them anyway when the user row goes. Calling this as well makes the step
// explicit and returns the counts for the deletion's log.
//
// It runs inside the caller's transaction and never commits on its own. If the
// account deletion fails, nothing here happens either.

import type { Db } from '../db/db.ts';

export async function deleteAcademicsDataForUser(
  tx: Db,
  userId: number,
): Promise<{ reviews: number; tips: number }> {
  const reviews = await tx.query('delete from academics_course_reviews where user_id = $1 returning id', [userId]);
  const tips = await tx.query('delete from academics_bidding_tips where user_id = $1 returning id', [userId]);
  return { reviews: reviews.length, tips: tips.length };
}
