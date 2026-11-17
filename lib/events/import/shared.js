// Shared by the importer's sources: the event shape they return, the
// import window and the check on each event's link.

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

/**
 * An imported event's link as it will be saved and shown, or null when it
 * isn't safe to show. Only an absolute https URL on one of `hosts` is kept.
 * Hosts are compared exactly, so a look-alike such as
 * events.stanford.edu.evil.com doesn't match, and a link with a user name,
 * a password or a port is refused too.
 * @param {unknown} raw
 * @param {readonly string[]} hosts
 * @returns {string | null}
 */
export function linkOnHost(raw, hosts) {
  if (typeof raw !== 'string') return null;
  let url;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  return hosts.includes(url.hostname) ? url.toString() : null;
}
