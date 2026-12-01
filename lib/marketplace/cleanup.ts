// Deletes photos Marketplace no longer needs, so storage stays small as the
// whole class uses it (docs/modules/marketplace.md, "Photo storage"):
// photos of listings sold more than PHOTO_RETENTION.soldDays ago. It uses the
// database to find them, so it costs no Blob list operations. (Unsaved photos
// expire after an hour: the in-memory store drops them itself, and the Blob
// store deletes a student's abandoned ones on their next upload.)
//
// It runs from the upload route, at most once an hour per server: storage
// only grows when someone uploads, so cleaning up there keeps it in check
// without a scheduled job.

import { logError } from './http.ts';
import { getPhotoStore, type PhotoStore } from './photos.ts';
import { getListingStore, type ListingStore } from './store.ts';

const HOUR_MS = 60 * 60 * 1000;

const g = globalThis as typeof globalThis & { __gsbMarketplaceCleanupAt?: number };

/** Deletes old sold listings' photos now. Returns how many were deleted. */
export async function cleanUpOldPhotos(
  now = new Date(),
  stores: { listings: ListingStore; photos: Pick<PhotoStore, 'delete'> } = {
    listings: getListingStore(),
    photos: getPhotoStore(),
  },
): Promise<number> {
  const urls = await stores.listings.removeOldSoldPhotos(now);
  await Promise.all(urls.map((url) => stores.photos.delete(url)));
  return urls.length;
}

/** cleanUpOldPhotos, unless this server already ran it in the last hour. Never throws. */
export async function cleanUpOldPhotosHourly(now = new Date()): Promise<void> {
  if (g.__gsbMarketplaceCleanupAt !== undefined && now.getTime() - g.__gsbMarketplaceCleanupAt < HOUR_MS) return;
  g.__gsbMarketplaceCleanupAt = now.getTime();
  try {
    await cleanUpOldPhotos(now);
  } catch (e) {
    logError('Cleaning up old Marketplace photos failed', e);
  }
}
