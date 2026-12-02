// Telling a sample listing apart from a real one. Every sample's description
// ends with SAMPLE_DESCRIPTION_NOTE (lib/marketplace/seed.ts adds it), so the
// grid can label it and the listing page can leave out Contact seller.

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
