// Input validation for creating and editing events.
//
// Pure functions, no dependencies. Rules come from docs/modules/events.md
// ("Server rules"). Messages are shown to students as is, so they follow
// design-system/voice-and-writing.md: say what to do, in one or two sentences,
// with no blame.

import { parseDateTimeLocal, pacificToUtc } from './calendar.js';

export const CATEGORIES = /** @type {const} */ (['academic', 'social', 'sports', 'career']);

/** @typedef {typeof CATEGORIES[number]} Category */

/** Chip label for each category (sentence case, as in the writing guide). */
export const CATEGORY_LABELS = Object.freeze({
  academic: 'Academic',
  social: 'Social',
  sports: 'Sports',
  career: 'Career',
});

export const LIMITS = Object.freeze({
  titleMin: 3,
  titleMax: 120,
  descriptionMax: 2000,
  locationMax: 200,
  capacityMax: 10000,
});

/**
 * Raw form input. Dates are either Date instances or `datetime-local` strings
 * ('YYYY-MM-DDTHH:mm'), which are read as Pacific time.
 * @typedef {{
 *   title?: unknown,
 *   description?: unknown,
 *   category?: unknown,
 *   location?: unknown,
 *   startsAt?: unknown,
 *   endsAt?: unknown,
 *   capacity?: unknown,
 * }} EventInput
 */

/**
 * Cleaned event fields, ready for the database.
 * @typedef {{
 *   title: string,
 *   description: string | null,
 *   category: Category,
 *   location: string | null,
 *   startsAt: Date,
 *   endsAt: Date,
 *   capacity: number | null,
 * }} EventFields
 */

/**
 * @typedef {{ ok: true, value: EventFields } | { ok: false, errors: Partial<Record<keyof EventInput, string>> }} EventValidationResult
 */

/**
 * Validate an event form.
 *
 * `now` is passed in so tests are deterministic. New events (and edits) can't
 * start in the past; editing an event that has already started is blocked
 * separately (see `isEventOpen` in signups.js).
 *
 * @param {EventInput} input
 * @param {{ now: Date }} options
 * @returns {EventValidationResult}
 */
export function validateEvent(input, { now }) {
  /** @type {Partial<Record<keyof EventInput, string>>} */
  const errors = {};

  const title = cleanText(input.title);
  if (title.length === 0) {
    errors.title = 'Enter a title.';
  } else if (title.length < LIMITS.titleMin) {
    errors.title = `Write at least ${LIMITS.titleMin} characters.`;
  } else if (title.length > LIMITS.titleMax) {
    errors.title = `Shorten the title to ${formatCount(LIMITS.titleMax)} characters or fewer.`;
  }

  const description = cleanText(input.description);
  if (description.length > LIMITS.descriptionMax) {
    errors.description = `Shorten the description to ${formatCount(LIMITS.descriptionMax)} characters or fewer.`;
  }

  const location = cleanText(input.location);
  if (location.length > LIMITS.locationMax) {
    errors.location = `Shorten the location to ${formatCount(LIMITS.locationMax)} characters or fewer.`;
  }

  const category = typeof input.category === 'string' ? input.category.trim() : '';
  if (!isCategory(category)) {
    errors.category = 'Choose a category.';
  }

  const startsAt = parseInstant(input.startsAt);
  const endsAt = parseInstant(input.endsAt);
  if (!startsAt) errors.startsAt = 'Enter a start date and time.';
  if (!endsAt) errors.endsAt = 'Enter an end date and time.';
  if (startsAt && startsAt.getTime() < now.getTime()) {
    errors.startsAt = 'Choose a time in the future.';
  }
  if (startsAt && endsAt && endsAt.getTime() <= startsAt.getTime()) {
    errors.endsAt = 'Choose an end time after the start time.';
  }

  const capacity = parseCapacity(input.capacity);
  if (capacity === undefined) {
    errors.capacity = `Enter a whole number from 1 to ${formatCount(LIMITS.capacityMax)}. Leave it empty for no limit.`;
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    value: {
      title,
      description: description || null,
      category: /** @type {Category} */ (category),
      location: location || null,
      startsAt: /** @type {Date} */ (startsAt),
      endsAt: /** @type {Date} */ (endsAt),
      capacity: /** @type {number | null} */ (capacity),
    },
  };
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

/**
 * Capacity from a form field: empty → null (no limit); a whole number 1–max →
 * that number; anything else → undefined (invalid).
 * @param {unknown} value
 * @returns {number | null | undefined}
 */
export function parseCapacity(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') {
    const s = value.trim();
    if (s === '') return null;
    if (!/^\d+$/.test(s)) return undefined;
    value = Number(s);
  }
  if (typeof value !== 'number' || !Number.isInteger(value)) return undefined;
  return value >= 1 && value <= LIMITS.capacityMax ? value : undefined;
}

/**
 * @param {unknown} value
 * @returns {Date | null}
 */
function parseInstant(value) {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const local = parseDateTimeLocal(value);
  return local ? pacificToUtc(local) : null;
}

/**
 * Digits with thousands separators, as in the writing guide ("10,000").
 * @param {number} n
 */
function formatCount(n) {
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
