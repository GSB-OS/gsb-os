'use server';
// Server actions for Marketplace. Every check here runs on the server; the
// form's own checks are only there to answer faster.

import { redirect } from 'next/navigation';
import { requireUser } from './foundation.ts';
import { logError } from './http.ts';
import { canDelete, isSeller } from './permissions.js';
import { getPhotoStore } from './photos.ts';
import { getListingStore, ListingLimitError, PhotoTakenError, type ListingStatus } from './store.ts';
import { LIMITS, validateListing, type ListingFields } from './validation.js';

export type ListingFormValues = { title: string; description: string; category: string; price: string };

export type ListingField = keyof ListingFormValues | 'photos';

export type ListingFormState = {
  errors: Partial<Record<ListingField | 'form', string>>;
  values: ListingFormValues;
} | null;

type ReadForm =
  | { ok: true; values: ListingFormValues; fields: ListingFields; photoUrls: string[] }
  | { ok: false; state: NonNullable<ListingFormState> };

/**
 * Read and check the listing form. `photoAllowed` says which photo URLs this
 * submission may use: only photos the student uploaded that aren't on a
 * different listing (photos.ts, canAttach).
 */
async function readForm(
  formData: FormData,
  photoAllowed: (url: string) => Promise<boolean>,
  maxPhotos: number = LIMITS.photosMax,
): Promise<ReadForm> {
  const values: ListingFormValues = {
    title: text(formData.get('title')),
    description: text(formData.get('description')),
    category: text(formData.get('category')),
    price: text(formData.get('price')),
  };

  const result = validateListing(values);
  const errors: Partial<Record<ListingField | 'form', string>> = result.ok ? {} : { ...result.errors };

  const photoUrls = [...new Set(formData.getAll('photoUrl').map(text).filter(Boolean))];
  if (photoUrls.length > maxPhotos) {
    errors.photos =
      maxPhotos < LIMITS.photosMax
        ? `Photo uploads are busy this month, so listings can have up to ${maxPhotos} photos for now. Remove ${photoUrls.length - maxPhotos} to continue.`
        : `Add up to ${maxPhotos} photos. Remove ${photoUrls.length - maxPhotos} to continue.`;
  } else if (!(await Promise.all(photoUrls.map(photoAllowed))).every(Boolean)) {
    errors.photos = "A photo didn't upload. Remove it and add it again.";
  }

  if (!result.ok || Object.keys(errors).length > 0) return { ok: false, state: { errors, values } };
  return { ok: true, values, fields: result.value, photoUrls };
}

const SAVE_FAILED = "We couldn't save your listing. Try again in a minute.";
const PHOTO_TAKEN = "A photo didn't upload. Remove it and add it again.";

/** Create a listing from the /marketplace/new form, then open it. */
export async function createListing(_prev: ListingFormState, formData: FormData): Promise<ListingFormState> {
  const user = await requireUser('/marketplace/new');
  const photos = getPhotoStore();
  const form = await readForm(formData, (url) => photos.canAttach(url, user.id, null), await photos.photosPerListing());
  if (!form.ok) return form.state;

  const store = getListingStore();
  let id: number;
  try {
    ({ id } = await store.create({ sellerId: user.id, ...form.fields, photoUrls: form.photoUrls }));
    // Claims the photos for real. If a second submission of the same form
    // got them first, undo this listing instead of sharing the photos.
    if (!(await photos.attach(form.photoUrls, id, user.id))) {
      await store.delete(id);
      return { errors: { photos: PHOTO_TAKEN }, values: form.values };
    }
  } catch (e) {
    if (e instanceof PhotoTakenError) return { errors: { photos: PHOTO_TAKEN }, values: form.values };
    // Too many listings (SA-32). The photos stay unattached, so they expire.
    if (e instanceof ListingLimitError) return { errors: { form: e.message }, values: form.values };
    logError('Creating a Marketplace listing failed', e);
    return { errors: { form: SAVE_FAILED }, values: form.values };
  }

  redirect(`/marketplace/${id}?done=created`);
}

/**
 * Seller only: save the /marketplace/[id]/edit form. Photos the seller
 * removed are deleted from storage after the listing is saved.
 */
export async function updateListing(_prev: ListingFormState, formData: FormData): Promise<ListingFormState> {
  const id = listingId(formData);
  const user = await requireUser(`/marketplace/${id}/edit`);
  const store = getListingStore();
  const listing = await store.get(id);
  if (!listing) redirect('/marketplace');
  if (!isSeller(user, listing)) redirect(`/marketplace/${id}?done=not-allowed`);

  // The listing's own photos, or new ones this student just uploaded.
  const photos = getPhotoStore();
  // A listing that already has more photos than today's cap keeps them.
  const maxPhotos = Math.max(await photos.photosPerListing(), listing.photoUrls.length);
  const form = await readForm(formData, (url) => photos.canAttach(url, user.id, id), maxPhotos);
  if (!form.ok) return form.state;

  try {
    // Claim the photos first, so nothing is saved if one was taken meanwhile.
    if (!(await photos.attach(form.photoUrls, id, user.id))) {
      return { errors: { photos: PHOTO_TAKEN }, values: form.values };
    }
    await store.update(id, { ...form.fields, photoUrls: form.photoUrls });
  } catch (e) {
    if (e instanceof PhotoTakenError) return { errors: { photos: PHOTO_TAKEN }, values: form.values };
    logError('Updating a Marketplace listing failed', e);
    return { errors: { form: SAVE_FAILED }, values: form.values };
  }

  // Delete the photos the seller removed, but only ones that are on this listing.
  const kept = new Set(form.photoUrls);
  await Promise.all(
    listing.photoUrls
      .filter((url) => !kept.has(url))
      .map(async (url) => {
        if (await photos.isOnListing(url, id)) await photos.delete(url);
      }),
  );
  redirect(`/marketplace/${id}?done=updated`);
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
  try {
    await store.setStatus(id, status);
  } catch (e) {
    // Relisting when the seller already has the most listings for sale (SA-32).
    if (e instanceof ListingLimitError) redirect(`/marketplace/${id}?done=too-many`);
    throw e;
  }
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
  const own = await Promise.all(listing.photoUrls.map(async (url) => ((await photos.isOnListing(url, id)) ? url : null)));
  await Promise.all(own.filter((url): url is string => url !== null).map((url) => photos.delete(url)));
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
