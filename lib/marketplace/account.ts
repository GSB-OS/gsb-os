// Marketplace's part of deleting an account (CLAUDE.md hard rule 5; security
// audit SA-04). The foundation's deleteAccount(userId) should call this
// before it deletes the user. It removes every listing the student posted
// (active and sold) and every photo they uploaded, including ones picked in a
// form but never saved. With Postgres, `on delete cascade` from listings to
// users removes the rows; the photo files still need this call, because the
// cascade can't delete files in Vercel Blob.

import { getPhotoStore, type PhotoStore } from './photos.ts';
import { getListingStore, type ListingStore } from './store.ts';

export async function deleteMarketplaceDataForUser(
  userId: number,
  stores: { listings: ListingStore; photos: PhotoStore } = { listings: getListingStore(), photos: getPhotoStore() },
): Promise<{ listings: number; photos: number }> {
  const mine = [
    ...(await stores.listings.listBySeller(userId, 'active')),
    ...(await stores.listings.listBySeller(userId, 'sold')),
  ];
  // Photos first: if this fails halfway, the listings are still there to retry with.
  const photos = await stores.photos.deleteAllByUploader(userId);
  for (const listing of mine) await stores.listings.delete(listing.id);
  return { listings: mine.length, photos };
}
