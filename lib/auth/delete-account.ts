// Deleting an account (CLAUDE.md hard rule 5; security audit SA-04, #44).
//
// One call removes everything a student has in GSB OS:
//
// 1. Marketplace: their listings and every photo they uploaded. This runs
//    first and on its own, because photo files live outside the database
//    and a transaction can't take them back. If a later step fails, the
//    student can try again and nothing is left half done in the database.
// 2. In one transaction:
//    - Events: their sign-ups, and the next waitlisted students move into
//      any spot they held. Events they organized stay, without their name.
//    - Academics: their course reviews and bidding tips.
//    - Rideshare: the rides they posted (with everyone's seats, flights and
//      join/leave history on them), their seats and flights in other rides,
//      and their own join/leave history.
//    - The users row. Foreign keys cascade to sessions and anything else that
//      references users (and, with per-student encryption, the student's key
//      goes with the row, so anything still encrypted with it is unreadable).
//
// Module owners: when your module stores something per student, add its
// cleanup here (inside the transaction if it's only database rows) and to the
// test in tests/auth/delete-account.test.js.

import type { Db } from '../db/db.ts';
import { deleteAcademicsDataForUser } from '../academics/account.ts';
import { releaseAccountSignups } from '../events/mutations.ts';
import { deleteMarketplaceDataForUser } from '../marketplace/account.ts';
import { deleteRideshareDataForUser } from '../rideshare/store.ts';
import type { ListingStore } from '../marketplace/store.ts';
import type { PhotoStore } from '../marketplace/photos.ts';
import { verifyPassword } from './password.ts';

export type DeletedAccount = {
  listings: number;
  photos: number;
  reviews: number;
  tips: number;
  /** Events where someone moved off the waitlist into the student's spot. */
  eventsWithPromotions: number;
  /** Rides they posted. */
  rides: number;
  /** Their seats in rides other students posted. */
  rideMemberships: number;
};

/** Deletes the account and everything that belongs to it. Returns null if there was no such user. */
export async function deleteAccount(
  db: Db,
  userId: number,
  {
    now = new Date(),
    marketplace,
  }: { now?: Date; marketplace?: { listings: ListingStore; photos: PhotoStore } } = {},
): Promise<DeletedAccount | null> {
  const exists = await db.query('select 1 from users where id = $1', [userId]);
  if (exists.length === 0) return null;

  const market = await deleteMarketplaceDataForUser(userId, marketplace);
  return db.transaction(async (tx) => {
    const promoted = await releaseAccountSignups(tx, userId, { now });
    const academics = await deleteAcademicsDataForUser(tx, userId);
    const rideshare = await deleteRideshareDataForUser(tx, userId);
    await tx.query('delete from users where id = $1', [userId]);
    return {
      listings: market.listings,
      photos: market.photos,
      reviews: academics.reviews,
      tips: academics.tips,
      eventsWithPromotions: promoted.size,
      rides: rideshare.rides,
      rideMemberships: rideshare.memberships,
    };
  });
}

/** True if `password` is this user's password. Deleting an account asks for it again. */
export async function checkPassword(db: Db, userId: number, password: string): Promise<boolean> {
  const [row] = await db.query<{ password_hash: string | null }>('select password_hash from users where id = $1', [userId]);
  return !!row?.password_hash && (await verifyPassword(password, row.password_hash));
}
