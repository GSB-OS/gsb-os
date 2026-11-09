// Input validation for creating and editing events.
//
// Pure functions, no dependencies. Rules come from docs/modules/events.md
// ("Server rules"). Messages are written to be shown to students as is.

import { parseDateTimeLocal, pacificToUtc } from './calendar.js';

export const CATEGORIES = /** @type {const} */ (['academic', 'social', 'sports', 'career']);

/** @typedef {typeof CATEGORIES[number]} Category */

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
  if (title.length < LIMITS.titleMin || title.length > LIMITS.titleMax) {
    errors.title = `Title must be ${LIMITS.titleMin}–${LIMITS.titleMax} characters.`;
  }

  const description = cleanText(input.description);
  if (description.length > LIMITS.descriptionMax) {
    errors.description = `Description can be at most ${LIMITS.descriptionMax} characters.`;
  }

  const location = cleanText(input.location);
  if (location.length > LIMITS.locationMax) {
    errors.location = `Location can be at most ${LIMITS.locationMax} characters.`;
  }

  const category = typeof input.category === 'string' ? input.category.trim() : '';
  if (!isCategory(category)) {
    errors.category = 'Choose a category: academic, social, sports or career.';
  }

  const startsAt = parseInstant(input.startsAt);
  const endsAt = parseInstant(input.endsAt);
  if (!startsAt) errors.startsAt = 'Enter a valid start date and time.';
  if (!endsAt) errors.endsAt = 'Enter a valid end date and time.';
  if (startsAt && startsAt.getTime() < now.getTime()) {
    errors.startsAt = "An event can't start in the past.";
  }
  if (startsAt && endsAt && endsAt.getTime() <= startsAt.getTime()) {
    errors.endsAt = 'The end time must be after the start time.';
  }

  const capacity = parseCapacity(input.capacity);
  if (capacity === undefined) {
    errors.capacity = `Capacity must be a whole number from 1 to ${LIMITS.capacityMax}, or empty for no limit.`;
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
 * Trim, and collapse Windows line endings so length limits match what the
 * student sees.
 * @param {unknown} value
 * @returns {string}
 */
function cleanText(value) {
  return typeof value === 'string' ? value.replace(/\r\n/g, '\n').trim() : '';
}
