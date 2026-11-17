'use server';
// Server actions for Marketplace. Every check here runs on the server; the
// form's own checks are only there to answer faster.

import { redirect } from 'next/navigation';
import { requireUser } from './foundation.ts';
import { logError } from './http.ts';
import { canDelete, isSeller } from './permissions.js';
import { getPhotoStore } from './photos.ts';
import { getListingStore, type ListingStatus } from './store.ts';
import { LIMITS, validateListing } from './validation.js';

export type ListingFormValues = { title: string; description: string; category: string; price: string };

export type ListingField = keyof ListingFormValues | 'photos';

export type CreateListingState = {
  errors: Partial<Record<ListingField | 'form', string>>;
  values: ListingFormValues;
} | null;

/** Create a listing from the /marketplace/new form, then open it. */
export async function createListing(_prev: CreateListingState, formData: FormData): Promise<CreateListingState> {
  const user = await requireUser('/marketplace/new');

  const values: ListingFormValues = {
    title: text(formData.get('title')),
    description: text(formData.get('description')),
    category: text(formData.get('category')),
    price: text(formData.get('price')),
  };

  const result = validateListing(values);
  const errors: Partial<Record<ListingField | 'form', string>> = result.ok ? {} : { ...result.errors };

  const photoUrls = [...new Set(formData.getAll('photoUrl').map(text).filter(Boolean))];
  const photos = getPhotoStore();
  if (photoUrls.length > LIMITS.photosMax) {
    errors.photos = `Add up to ${LIMITS.photosMax} photos. Remove ${photoUrls.length - LIMITS.photosMax} to continue.`;
  } else if (!photoUrls.every((url) => photos.canAttach(url, user.id, null))) {
    // Only photos this student uploaded, not on another listing (see photos.ts).
    errors.photos = "A photo didn't upload. Remove it and add it again.";
  }

  if (!result.ok || Object.keys(errors).length > 0) return { errors, values };

  let id: number;
  try {
    ({ id } = await getListingStore().create({
      sellerId: user.id,
      sellerName: shortName(user.name),
      sellerEmail: user.email,
      ...result.value,
      photoUrls,
    }));
    await photos.attach(photoUrls, id);
  } catch (e) {
    logError('Creating a Marketplace listing failed', e);
    return { errors: { form: "We couldn't save your listing. Try again in a minute." }, values };
  }

  redirect(`/marketplace/${id}?done=created`);
}

/** Seller only: take a listing out of the grid. */
export async function markSold(formData: FormData): Promise<void> {
  await changeStatus(formData, 'sold');
}

/** Seller only: put a sold listing back in the grid. */
export async function relist(formData: FormData): Promise<void> {
  await changeStatus(formData, 'active');
}

async function changeStatus(formData: FormData, status: ListingStatus): Promise<void> {
  const id = listingId(formData);
  const user = await requireUser(`/marketplace/${id}`);
  const store = getListingStore();
  const listing = await store.get(id);
  if (!listing) redirect('/marketplace');
  if (!isSeller(user, listing)) redirect(`/marketplace/${id}?done=not-allowed`);
  await store.setStatus(id, status);
  redirect(`/marketplace/${id}?done=${status === 'sold' ? 'sold' : 'relisted'}`);
}

/**
 * The seller deletes their listing, or an admin removes it. Photos are
 * deleted first, then the listing. Goes back to My listings (seller) or the
 * grid (admin).
 */
export async function deleteListing(formData: FormData): Promise<void> {
  const id = listingId(formData);
  const user = await requireUser(`/marketplace/${id}`);
  const store = getListingStore();
  const listing = await store.get(id);
  if (!listing) redirect('/marketplace');
  if (!canDelete(user, listing)) redirect(`/marketplace/${id}?done=not-allowed`);

  // Only this listing's own photos (photos.ts), so nothing else can lose a photo.
  const photos = getPhotoStore();
  await Promise.all(listing.photoUrls.filter((url) => photos.isOnListing(url, id)).map((url) => photos.delete(url)));
  await store.delete(id);
  redirect(isSeller(user, listing) ? '/marketplace/mine?done=deleted' : '/marketplace?done=removed');
}

/** The listing id from a hidden form field; anything else goes back to the grid. */
function listingId(formData: FormData): number {
  const id = Number(text(formData.get('id')));
  if (!Number.isSafeInteger(id) || id < 1) redirect('/marketplace');
  return id;
}

function text(value: FormDataEntryValue | null): string {
  return typeof value === 'string' ? value : '';
}

/** "Bruno Trindade" → "Bruno T." (writing guide: people in public lists). */
function shortName(name: string): string {
  const [first, ...rest] = name.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last[0].toUpperCase()}.` : first;
}
