// Upload limits for listing photos: what one student can upload, so a bug or
// a misbehaving client can't fill memory now or run up Vercel Blob storage
// later. Pure functions; the photo store keeps the counts and calls these.
// Numbers are explained in docs/modules/marketplace.md ("Cost controls").

export const UPLOAD_LIMITS = Object.freeze({
  /** Uploads per student per minute. A full listing is 5 photos, so this allows a retry or two. */
  perMinute: 10,
  /** Photos a student has uploaded but not yet put on a listing. */
  unattachedMax: 15,
  /** Photos a student can have stored in all, attached or not (5 per listing × 12 listings). */
  totalMax: 60,
  /** Unattached photos are deleted after this long (the form was abandoned). */
  unattachedTtlMs: 60 * 60 * 1000,
});

/**
 * @typedef {{ uploaderId: number, listingId: number | null, createdAt: Date }} PhotoRecord
 */

/**
 * Why this student can't upload another photo right now, or null if they can.
 * @param {readonly PhotoRecord[]} theirPhotos every photo the student has stored now
 * @param {Date} now
 * @returns {string | null}
 */
export function uploadProblem(theirPhotos, now) {
  const minuteAgo = now.getTime() - 60_000;
  const recent = theirPhotos.filter((p) => p.createdAt.getTime() > minuteAgo).length;
  if (recent >= UPLOAD_LIMITS.perMinute) {
    return "You've added a lot of photos in the last minute. Wait a minute, then try again.";
  }
  const unattached = theirPhotos.filter((p) => p.listingId === null).length;
  if (unattached >= UPLOAD_LIMITS.unattachedMax) {
    return 'Save the listing you\'re working on before adding more photos, or try again in an hour.';
  }
  if (theirPhotos.length >= UPLOAD_LIMITS.totalMax) {
    return `You've reached the limit of ${UPLOAD_LIMITS.totalMax} photos. Delete a listing you don't need to add more.`;
  }
  return null;
}

/**
 * Whether an unattached photo has been waiting too long and should be deleted.
 * @param {PhotoRecord} photo
 * @param {Date} now
 */
export function isExpired(photo, now) {
  return photo.listingId === null && now.getTime() - photo.createdAt.getTime() > UPLOAD_LIMITS.unattachedTtlMs;
}
