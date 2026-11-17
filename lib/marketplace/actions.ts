'use server';
// Server actions for Marketplace. Every check here runs on the server; the
// form's own checks are only there to answer faster.

import { redirect } from 'next/navigation';
import { requireUser } from './foundation.ts';
import { logError } from './http.ts';
import { getPhotoStore } from './photos.ts';
import { getListingStore } from './store.ts';
import { LIMITS, validateListing } from './validation.js';

export type ListingFormValues = { title: string; description: string; category: string; price: string };

export type ListingField = keyof ListingFormValues | 'photos';

export type CreateListingState = {
  errors: Partial<Record<ListingField | 'form', string>>;
  values: ListingFormValues;
} | null;

/** Create a listing from the /marketplace/new form, then go back to the grid. */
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

  try {
    const { id } = await getListingStore().create({
      sellerId: user.id,
      sellerName: shortName(user.name),
      ...result.value,
      photoUrls,
    });
    await photos.attach(photoUrls, id);
  } catch (e) {
    logError('Creating a Marketplace listing failed', e);
    return { errors: { form: "We couldn't save your listing. Try again in a minute." }, values };
  }

  redirect('/marketplace?created=1');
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
