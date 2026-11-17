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
