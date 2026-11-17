// Where an event comes from, for labels and the source filter.
// 'gsb_os' events are created here by group leaders and admins; the others
// are imported daily from public Stanford calendars (lib/events/import/).

/** @typedef {'gsb_os' | 'stanford_events' | 'gsb_site' | 'stanford_live'} EventSource */

/** Names shown on cards, event pages and the registration link. */
export const SOURCE_LABELS = Object.freeze({
  gsb_os: 'GSB OS',
  stanford_events: 'Stanford Events',
  gsb_site: 'GSB website',
  stanford_live: 'Stanford Live',
});

/** The same names inside a sentence: "listed on the GSB website". */
export const SOURCE_IN_SENTENCE = Object.freeze({
  ...SOURCE_LABELS,
  gsb_site: 'the GSB website',
});

/**
 * The one host each imported source's links may point at. Anything else (a
 * different host, http:, a port, a user name) is never rendered as a link.
 */
export const SOURCE_HOSTS = Object.freeze({
  stanford_events: 'events.stanford.edu',
  gsb_site: 'www.gsb.stanford.edu',
  stanford_live: 'live.stanford.edu',
});

/**
 * An imported event's link, if it's https on its source's own host; otherwise
 * null, so the page shows no link. Imported links come from third-party JSON
 * and scraped HTML, so they're checked before they're ever an href.
 * @param {string} source
 * @param {unknown} url
 * @returns {string | null}
 */
export function safeExternalUrl(source, url) {
  const host = Object.hasOwn(SOURCE_HOSTS, source) ? SOURCE_HOSTS[/** @type {keyof typeof SOURCE_HOSTS} */ (source)] : null;
  if (!host || typeof url !== 'string' || url.length > 2048) return null;
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' || parsed.hostname !== host || parsed.port || parsed.username || parsed.password) {
    return null;
  }
  return parsed.toString();
}

/**
 * True for events imported from another site: no sign-up, capacity or
 * waitlist here, and no editing in GSB OS.
 * @param {string} source
 */
export function isImported(source) {
  return source !== 'gsb_os';
}

/** The source filter on /events and the calendar: ?from=groups or ?from=stanford. */
export const ORIGINS = /** @type {const} */ (['groups', 'stanford']);
/** @typedef {typeof ORIGINS[number]} Origin */

export const ORIGIN_LABELS = Object.freeze({ groups: 'Group events', stanford: 'Stanford calendars' });

/**
 * @param {unknown} value
 * @returns {Origin | null}
 */
export function parseOriginParam(value) {
  return value === 'groups' || value === 'stanford' ? value : null;
}

/**
 * The filtered events, for empty states: "academic group events", "events
 * from Stanford calendars", "sports events".
 * @param {string | null} category
 * @param {Origin | null} origin
 */
export function filteredEventsText(category, origin) {
  const kind = `${category ? `${category} ` : ''}${origin === 'groups' ? 'group ' : ''}events`;
  return origin === 'stanford' ? `${kind} from Stanford calendars` : kind;
}
