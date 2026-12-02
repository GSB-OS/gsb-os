// Input validation for creating and editing Marketplace listings.
//
// Pure functions, no dependencies. Rules come from docs/modules/marketplace.md
// ("Server rules"). Messages are shown to students as is, so they follow
// design-system/voice-and-writing.md: say what to do, in one or two sentences,
// with no blame.

export const CATEGORIES = /** @type {const} */ ([
  'furniture',
  'electronics',
  'books',
  'clothing',
  'tickets',
  'housing',
  'other',
]);

/** @typedef {typeof CATEGORIES[number]} Category */

/** Chip label for each category (sentence case, as in the writing guide). */
export const CATEGORY_LABELS = Object.freeze({
  furniture: 'Furniture',
  electronics: 'Electronics',
  books: 'Books',
  clothing: 'Clothing',
  tickets: 'Tickets',
  housing: 'Housing',
  other: 'Other',
});

export const LIMITS = Object.freeze({
  titleMax: 100,
  descriptionMax: 2000,
  priceMaxCents: 100_000_00, // $100,000
  photosMax: 5,
  photoMaxBytes: 5 * 1024 * 1024, // 5 MB
});

/** Photo types the upload accepts. HEIC is what iPhones save by default. */
export const PHOTO_TYPES = Object.freeze(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);

/**
 * Raw form input.
 * @typedef {{
 *   title?: unknown,
 *   description?: unknown,
 *   category?: unknown,
 *   price?: unknown,
 * }} ListingInput
 */

/**
 * Cleaned listing fields, ready for the database.
 * @typedef {{
 *   title: string,
 *   description: string,
 *   category: Category,
 *   priceCents: number,
 * }} ListingFields
 */

/**
 * @typedef {{ ok: true, value: ListingFields } | { ok: false, errors: Partial<Record<keyof ListingInput, string>> }} ListingValidationResult
 */

/**
 * Validate a listing form (everything except photos; see validatePhotos).
 * @param {ListingInput} input
 * @returns {ListingValidationResult}
 */
export function validateListing(input) {
  /** @type {Partial<Record<keyof ListingInput, string>>} */
  const errors = {};

  const title = cleanText(input.title).replace(/\s+/g, ' ');
  if (title.length === 0) {
    errors.title = 'Enter a title.';
  } else if (title.length > LIMITS.titleMax) {
    errors.title = `Shorten the title to ${LIMITS.titleMax} characters or fewer.`;
  } else {
    const problem = contactInfoProblem(title);
    if (problem) errors.title = problem;
  }

  const description = cleanText(input.description);
  if (description.length > LIMITS.descriptionMax) {
    errors.description = `Shorten the description to ${formatCount(LIMITS.descriptionMax)} characters or fewer.`;
  } else {
    const problem = contactInfoProblem(description);
    if (problem) errors.description = problem;
  }

  const category = typeof input.category === 'string' ? input.category.trim() : '';
  if (!isCategory(category)) {
    errors.category = 'Choose a category.';
  }

  const price = parsePrice(input.price);
  if (!price.ok) errors.price = price.error;

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    value: {
      title,
      description,
      category: /** @type {Category} */ (category),
      priceCents: /** @type {{ ok: true, cents: number }} */ (price).cents,
    },
  };
}

/**
 * Price from the form, in dollars, to whole cents. Empty means free (the help
 * text says "Price in dollars. Leave empty if it's free."). Accepts "40",
 * "25.5", "25.50", "$1,200"; rejects negatives, more than two decimals and
 * anything over the limit.
 * @param {unknown} value
 * @returns {{ ok: true, cents: number } | { ok: false, error: string }}
 */
export function parsePrice(value) {
  const invalid = { ok: /** @type {const} */ (false), error: "Enter a price in dollars, like 40 or 25.50. Leave it empty if it's free." };
  if (value === null || value === undefined) return { ok: true, cents: 0 };
  if (typeof value === 'number') value = String(value);
  if (typeof value !== 'string') return invalid;

  if (value.trim() === '') return { ok: true, cents: 0 };
  const s = value.trim().replace(/^\$\s*/, '');
  // Digits with optional thousands commas (in groups of three), then optional cents.
  const m = /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return invalid;

  const dollars = Number(m[1].replace(/,/g, ''));
  const cents = dollars * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || cents > LIMITS.priceMaxCents) {
    return { ok: false, error: `Enter a price of $${formatCount(LIMITS.priceMaxCents / 100)} or less.` };
  }
  return { ok: true, cents };
}

/**
 * Check the photos picked for a listing. Photos are optional. Takes the
 * File-like objects from the form (only `type` and `size` are read).
 * @param {readonly { type?: string, size?: number }[]} photos
 * @returns {string | null} the message to show, or null if they're fine
 */
export function validatePhotos(photos) {
  if (photos.length > LIMITS.photosMax) {
    return `Add up to ${LIMITS.photosMax} photos. Remove ${photos.length - LIMITS.photosMax} to continue.`;
  }
  for (const [i, photo] of photos.entries()) {
    const which = photos.length === 1 ? 'That photo' : `Photo ${i + 1}`;
    if (!PHOTO_TYPES.includes(String(photo.type ?? '').toLowerCase())) {
      return `${which} isn't a JPG, PNG, WebP or HEIC file. Pick a different one.`;
    }
    if (typeof photo.size !== 'number' || photo.size <= 0) {
      return `${which} is empty. Pick a different one.`;
    }
    if (photo.size > LIMITS.photoMaxBytes) {
      return `${which} is larger than 5 MB. Pick a smaller one.`;
    }
  }
  return null;
}

/**
 * @param {unknown} value
 * @returns {value is Category}
 */
export function isCategory(value) {
  return typeof value === 'string' && /** @type {readonly string[]} */ (CATEGORIES).includes(value);
}

/**
 * Parse a `?category=` filter. Unknown values mean "all categories" (null).
 * @param {unknown} value
 * @returns {Category | null}
 */
export function parseCategoryParam(value) {
  return isCategory(value) ? value : null;
}

/** The grid's sort orders (?sort=); newest is the default and isn't in the URL. */
export const SORTS = Object.freeze(['newest', 'price-low', 'price-high']);

/** @typedef {'newest' | 'price-low' | 'price-high'} Sort */

/** Labels for the sort menu. */
export const SORT_LABELS = Object.freeze({
  newest: 'Newest first',
  'price-low': 'Price: low to high',
  'price-high': 'Price: high to low',
});

/**
 * Parse a `?sort=` value. Unknown values mean newest first.
 * @param {unknown} value
 * @returns {Sort}
 */
export function parseSortParam(value) {
  return typeof value === 'string' && /** @type {readonly string[]} */ (SORTS).includes(value)
    ? /** @type {Sort} */ (value)
    : 'newest';
}

/** The longest search the grid accepts; longer ones are cut. */
export const SEARCH_MAX = 80;

/**
 * The grid's ?q= search, tidied: trimmed, inner spaces collapsed and cut to
 * SEARCH_MAX. Null when there's nothing to search for.
 * @param {unknown} value
 * @returns {string | null}
 */
export function parseSearchParam(value) {
  if (typeof value !== 'string') return null;
  const q = value.replace(/\s+/g, ' ').trim().slice(0, SEARCH_MAX).trim();
  return q || null;
}

/**
 * A LIKE pattern that matches `q` anywhere, as plain text: \, % and _ are
 * escaped so a search for "50%" doesn't act as a wildcard. Use with
 * `ilike $n escape '\'`.
 * @param {string} q
 */
export function likePattern(q) {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

// ---- Contact info screening ----
//
// GSB OS stores no phone numbers, home addresses or financial data, and
// students contact each other by Stanford email only (CLAUDE.md, hard rule 1).
// These catch the common cases; the help text under the description says
// "Don't include your phone number or address. Buyers will email you."
// Same patterns as lib/rideshare/validation.js (security audit SA-19); moving
// them into one shared module needs Wakaba's OK, since that file is hers.

const PHONE = /(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const PAYMENT = /\b(?:venmo|zelle|cash\s?app|paypal)\b|\$[a-z][\w-]{2,}/i;
const STREET =
  // A number, then 1 to 3 words, then a street type: "655 Knight Way",
  // "12 Escondido Rd". At least one word, so "2 court tickets" passes.
  /\b\d{1,5}\s+(?:[a-z0-9.'-]+\s+){1,3}(?:st|street|ave|avenue|rd|road|blvd|boulevard|dr|drive|ln|lane|way|ct|court|pl|place|cir|circle)\b/i;

/**
 * Why listing text can't be saved, or null if it's fine.
 * @param {string} text
 * @returns {string | null}
 */
export function contactInfoProblem(text) {
  if (PHONE.test(text)) return 'Remove the phone number. Buyers will email you.';
  if (EMAIL.test(text)) return 'Remove the email address. Buyers already see your Stanford email.';
  if (PAYMENT.test(text)) return 'Remove payment details. Agree on how to pay when you meet.';
  if (STREET.test(text)) return 'Remove the street address. Say a general area instead, like "near campus".';
  return null;
}

/** Digits with thousands separators, as in the writing guide ("2,000"). */
function formatCount(/** @type {number} */ n) {
  return n.toLocaleString('en-US');
}

/**
 * Trim, and collapse Windows line endings so length limits match what the
 * student sees.
 * @param {unknown} value
 * @returns {string}
 */
function cleanText(value) {
  return typeof value === 'string' ? value.replace(/\r\n/g, '\n').trim() : '';
}

// ---- Photo type from the file's first bytes ----
//
// The browser's declared type (file.type) is whatever the client says, so the
// server checks the file's signature and stores the type it finds.

const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1']);

/**
 * The photo's real type from its first bytes, or null if it isn't a JPG, PNG,
 * WebP or HEIC image.
 * @param {Uint8Array} bytes
 * @returns {'image/jpeg' | 'image/png' | 'image/webp' | 'image/heic' | null}
 */
export function sniffPhotoType(bytes) {
  const ascii = (/** @type {number} */ from, /** @type {number} */ to) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b)) return 'image/png';
  if (bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (bytes.length >= 12 && ascii(4, 8) === 'ftyp' && HEIC_BRANDS.has(ascii(8, 12))) return 'image/heic';
  return null;
}
