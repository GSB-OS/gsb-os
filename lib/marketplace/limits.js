// Upload limits for listing photos: what one student can upload, so a bug or
// a misbehaving client can't fill memory now or run up Vercel Blob storage
// later. Pure functions; the photo store keeps the counts and calls these.
// Numbers follow the security audit (SA-08) and are explained in
// docs/modules/marketplace.md ("Cost controls").

export const UPLOAD_LIMITS = Object.freeze({
  /** Uploads per student in any rolling hour, counted even if the photo is deleted later. */
  perHour: 20,
  /** Photos a student has uploaded but not yet put on a listing: one listing's worth. */
  unattachedMax: 5,
  /** Photos a student can have stored in all (5 per listing × 12 listings). */
  totalMax: 60,
  /** Unattached photos are deleted after this long (the form was abandoned). */
  unattachedTtlMs: 60 * 60 * 1000,
});

const HOUR_MS = 60 * 60 * 1000;

/**
 * @typedef {{ uploaderId: number, listingId: number | null, createdAt: Date }} PhotoRecord
 */

/**
 * Why this student can't upload another photo right now, or null if they can.
 * @param {{ uploadTimes: readonly Date[], photos: readonly PhotoRecord[] }} student
 *   uploadTimes: when they uploaded, including photos deleted since;
 *   photos: the photos they have stored now
 * @param {Date} now
 * @returns {string | null}
 */
export function uploadProblem({ uploadTimes, photos }, now) {
  const hourAgo = now.getTime() - HOUR_MS;
  if (uploadTimes.filter((t) => t.getTime() > hourAgo).length >= UPLOAD_LIMITS.perHour) {
    return `You've added ${UPLOAD_LIMITS.perHour} photos in the last hour, the most we allow. Try again later.`;
  }
  if (photos.filter((p) => p.listingId === null).length >= UPLOAD_LIMITS.unattachedMax) {
    return `Add up to ${UPLOAD_LIMITS.unattachedMax} photos at a time. Remove one, or save your listing first.`;
  }
  if (photos.length >= UPLOAD_LIMITS.totalMax) {
    return `You've reached the limit of ${UPLOAD_LIMITS.totalMax} photos. Delete a listing you don't need to add more.`;
  }
  return null;
}

/**
 * Upload times still inside the rolling hour (older ones can be forgotten).
 * @param {readonly Date[]} uploadTimes
 * @param {Date} now
 */
export function recentUploads(uploadTimes, now) {
  const hourAgo = now.getTime() - HOUR_MS;
  return uploadTimes.filter((t) => t.getTime() > hourAgo);
}

/**
 * Whether an unattached photo has been waiting too long and should be deleted.
 * @param {PhotoRecord} photo
 * @param {Date} now
 */
export function isExpired(photo, now) {
  return photo.listingId === null && now.getTime() - photo.createdAt.getTime() > UPLOAD_LIMITS.unattachedTtlMs;
}

// Photo retention: photos of a sold listing are deleted this long after it's
// sold, so storage holds mostly listings that are still for sale. The listing
// itself stays (My listings, old links); it just shows no photos.

export const PHOTO_RETENTION = Object.freeze({
  /** Days after a listing is sold that its photos are deleted. */
  soldDays: 15,
});

// Site-wide photo budget for Vercel Blob on the free Hobby plan: 1 GB of
// storage and 2,000 advanced operations (uploads and lists) a month, and going
// over blocks Blob for 30 days. Each photo upload costs 1 operation (no grid
// thumbnails, so a 2-photo listing costs 2). Limits are read from the upload
// log in the database, never by listing Blob. Uploads pause before the limit;
// listings can still be posted without photos. Counted from the database, so
// it holds across servers.

export const PHOTO_BUDGET = Object.freeze({
  /**
   * Blob operations used by uploads in the last 30 days, summed exactly from
   * listing_photo_uploads (removed and abandoned photos included). 1,800 of
   * 2,000 leaves 200 for account deletions (one list each) and anything
   * unexpected.
   */
  opsPer30Days: 1800,
  /**
   * Once this many operations are used in 30 days (half the budget), new
   * listings get at most `reducedPhotosMax` photos, so the rest stretches to
   * about 800 more listings instead of about 180 at 5 photos each.
   */
  reducedFrom: 900,
  reducedPhotosMax: 2,
  /**
   * Photos stored on listings in all: about 0.85 GB at a generous 150 KB each
   * plus a 20 KB thumbnail, under the 1 GB limit (most photos are smaller).
   */
  storedMax: 5000,
});

export const PHOTOS_PAUSED =
  "Photo uploads are paused for now: the site has reached its monthly photo limit. You can still post your listing without photos and add them later.";

// Listing limits (security audit SA-32): how many listings one student can
// have for sale, and how fast they can create them, so a script can't flood
// the grid for everyone. Counted from the listings table, so they hold across
// every server instance.

export const LISTING_LIMITS = Object.freeze({
  /** Listings one student can have for sale at once (12 × 5 photos = the 60-photo total). */
  activeMax: 12,
  /** Listings one student can create in any rolling 24 hours (same as Events). */
  createPerDay: 10,
});

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Why this student can't create another listing right now, or null if they can.
 * @param {{ active: number, createdTimes: readonly Date[] }} seller
 *   active: their listings for sale now; createdTimes: when they created listings
 *   they still have (a deleted listing isn't counted, but it isn't in the grid either)
 * @param {Date} now
 * @returns {string | null}
 */
export function listingLimitProblem({ active, createdTimes }, now) {
  if (active >= LISTING_LIMITS.activeMax) {
    return `You have ${LISTING_LIMITS.activeMax} listings for sale, the most we allow. Mark one as sold or delete it, then try again.`;
  }
  const dayAgo = now.getTime() - DAY_MS;
  if (createdTimes.filter((t) => t.getTime() > dayAgo).length >= LISTING_LIMITS.createPerDay) {
    return `You've created ${LISTING_LIMITS.createPerDay} listings today, the most we allow. Try again tomorrow.`;
  }
  return null;
}

/**
 * How many photos a new listing may have, given the Blob operations uploads
 * used in the last 30 days: LIMITS.photosMax normally, fewer once half the
 * monthly budget is used.
 * @param {number} opsUsed
 * @param {number} normalMax LIMITS.photosMax
 */
export function photosPerListing(opsUsed, normalMax) {
  return opsUsed >= PHOTO_BUDGET.reducedFrom ? Math.min(normalMax, PHOTO_BUDGET.reducedPhotosMax) : normalMax;
}
