// Shared by the importer's sources: the event shape they return and the
// import window.

import { addDays, dateKey, pacificDate, pacificMidnight } from '../calendar.js';

/** Days imported from each source: today (Pacific) and the next 29 days. */
export const WINDOW_DAYS = 30;

/** @typedef {'stanford_events' | 'gsb_site' | 'stanford_live'} ImportSource */

/**
 * One event as a source returns it, ready to upsert.
 * @typedef {{
 *   source: ImportSource,
 *   externalId: string,
 *   externalUrl: string,
 *   title: string,
 *   startsAt: Date,
 *   endsAt: Date,
 *   location: string | null,
 *   description: string | null,
 *   status: 'scheduled' | 'cancelled',
 *   category: import('../validation.js').Category,
 * }} ImportedEvent
 */

/**
 * The import window: Pacific midnight today to Pacific midnight in 30 days.
 * @param {Date} now
 */
export function importWindow(now) {
  const today = pacificDate(now);
  return {
    firstDay: dateKey(today),
    start: pacificMidnight(today),
    end: pacificMidnight(addDays(today, WINDOW_DAYS)),
  };
}
