// Telling a sample listing apart from a real one. Every sample's description
// ends with SAMPLE_DESCRIPTION_NOTE (lib/marketplace/seed.ts adds it), so the
// grid can label it and the listing page can leave out Contact seller.
// Sample photos are static files in public/marketplace-samples/ (credits in
// its CREDITS.md), served by this site, so they cost no Blob operations.

export const SAMPLE_DESCRIPTION_NOTE = '(Sample listing for trying out GSB OS. It isn’t real.)';

/** True when a listing's description ends with the sample note. */
export function isSampleDescription(description: string): boolean {
  return description.endsWith(SAMPLE_DESCRIPTION_NOTE);
}

/**
 * The same check in SQL, for a query over `listings l`. The note is a
 * constant with no straight quote in it, so it's safe to put in the query.
 */
export const IS_SAMPLE_SQL = `(right(l.description, ${SAMPLE_DESCRIPTION_NOTE.length}) = '${SAMPLE_DESCRIPTION_NOTE.replaceAll("'", "''")}')`;

/** Where the sample photos are served from (public/marketplace-samples/). */
export const SAMPLE_PHOTO_PATH = '/marketplace-samples/';

/** The photo file for a sample listing: its title in lowercase, words joined by hyphens. */
export function samplePhotoFile(title: string): string {
  const slug = title
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `${slug}.jpg`;
}

/**
 * A sample's photo URL. listing_photos.blob_url is unique, and a preview
 * database can hold two sets of samples (the seed users' and the sample
 * sellers'), so the seller id makes each URL its own. The file is the same.
 */
export function samplePhotoUrl(title: string, sellerId: number): string {
  return `${SAMPLE_PHOTO_PATH}${samplePhotoFile(title)}?seller=${sellerId}`;
}

/** True for a sample photo's URL (served by this site, never stored in Blob). */
export function isSamplePhotoUrl(url: string): boolean {
  return url.startsWith(SAMPLE_PHOTO_PATH);
}
