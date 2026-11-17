// Source 2: www.gsb.stanford.edu/events, parsed from HTML (the site has no
// structured data or feed).
//
// The listing groups events under a date heading. Each row has a date or
// date range, sometimes a time, a title (usually linking to the event page),
// "On Campus" / "Online" / "Off Campus" and a one-line summary. Academic
// calendar rows ("Exams", "Winter Recess | No Classes") have no link.
//
// For rows in the import window that link to a GSB event page, the event page
// is read too: it has the time zone, the venue and the summary. Rows linking
// to another site (groups.stanford.edu) are imported from the listing alone;
// the importer never follows them. GSB OS only links to https pages on
// www.gsb.stanford.edu, so those rows, and any link that isn't https, link to
// the GSB events listing instead and are counted. Events that already came from
// events.stanford.edu (same title and start time) are skipped by the runner.
//
// gsb.stanford.edu asks for a 10 second crawl delay, so the listing is read
// only as far as the end of the window and event pages only when needed.

import { addDays, dateKey, pacificMidnight, pacificToUtc } from '../calendar.js';
import { categorize } from './categories.js';
import { cleanLine, collapse, decodeEntities, excerpt, stripHtml } from './text.js';
import { importWindow, linkOnHost } from './shared.js';
import { IMPORT_LIMITS } from './limits.js';

export const ORIGIN = 'https://www.gsb.stanford.edu';
export const LISTING_URL = `${ORIGIN}/events`;
/** The hosts an event's link may point to. */
export const LINK_HOSTS = Object.freeze(['www.gsb.stanford.edu', 'gsb.stanford.edu']);

/** @typedef {import('../calendar.js').PlainDate} PlainDate */
/** @typedef {import('./shared.js').ImportedEvent} ImportedEvent */

/**
 * One row of the listing.
 * @typedef {{
 *   title: string,
 *   href: string | null,
 *   firstDay: PlainDate,
 *   lastDay: PlainDate,
 *   time: { start: [number, number], end: [number, number] | null } | null,
 *   locationType: string | null,
 *   summary: string | null,
 * }} ListingRow
 */

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/**
 * "Tuesday, Nov 17, 2026", "Tuesday, November 17, 2026", "Feb 27" (year
 * from `fallbackYear`).
 * @param {string} text
 * @param {number | null} [fallbackYear]
 * @returns {PlainDate | null}
 */
export function parseGsbDate(text, fallbackYear = null) {
  const m = /([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2})(?:,\s*(\d{4}))?/.exec(decodeEntities(text));
  if (!m) return null;
  const month = MONTHS.indexOf(m[1].toLowerCase()) + 1;
  const year = m[3] ? Number(m[3]) : fallbackYear;
  const day = Number(m[2]);
  if (!month || !year || day < 1 || day > 31) return null;
  const date = { year, month, day };
  return dateKey(addDays(date, 0)) === dateKey(date) ? date : null;
}

/**
 * "12:00pm – 1:00pm", "6:00pm", "All Day". Null for all day, and for
 * "12:00am – 11:59pm", which the site uses for all-day events.
 * @param {string} text
 * @returns {{ start: [number, number], end: [number, number] | null } | null}
 */
export function parseGsbTime(text) {
  const times = [...decodeEntities(text).matchAll(/(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\.?/gi)].map((m) => {
    const h = Number(m[1]) % 12;
    return /** @type {[number, number]} */ ([m[3].toLowerCase() === 'p' ? h + 12 : h, Number(m[2] ?? 0)]);
  });
  if (times.length === 0) return null;
  const [start, end = null] = times;
  if (start[0] === 0 && start[1] === 0 && end && end[0] === 23 && end[1] === 59) return null;
  return { start, end };
}

/**
 * Text inside the first element whose class list includes `className`
 * (up to its first closing </div>, which is enough for these flat fields).
 * @param {string} html
 * @param {string} className
 */
function field(html, className) {
  // The class as a whole token: "date" must not match "event-date".
  const re = new RegExp(`class="(?:[^"]*\\s)?${className}(?:\\s[^"]*)?"[^>]*>([\\s\\S]*?)</div>`);
  const m = re.exec(html);
  return m ? m[1] : null;
}

/**
 * The date field of a row or an event page: a single date with a time, a
 * date range, or nothing.
 * @param {string} html
 * @param {PlainDate | null} headingDay
 */
function parseDateField(html, headingDay) {
  const dateText = field(html, 'date');
  const timeText = field(html, 'time');
  const range = /field--type-daterange[^>]*>([^<]*(?:&ndash;|–)[^<]*)</.exec(html);
  if (range) {
    const [a, b] = decodeEntities(range[1]).split('–');
    const firstDay = parseGsbDate(a, headingDay?.year);
    const lastDay = parseGsbDate(b, firstDay?.year ?? headingDay?.year);
    if (firstDay && lastDay) return { firstDay, lastDay, time: null };
  }
  // Event pages put a range in the date field: "Friday, Nov 20, 2026 – Saturday, Nov 21, 2026".
  const dateParts = dateText ? stripHtml(dateText).split('–') : [];
  if (dateParts.length === 2) {
    const firstDay = parseGsbDate(dateParts[0], headingDay?.year);
    const lastDay = parseGsbDate(dateParts[1], firstDay?.year ?? headingDay?.year);
    if (firstDay && lastDay) return { firstDay, lastDay, time: null };
  }
  const day = (dateText && parseGsbDate(stripHtml(dateText), headingDay?.year)) || headingDay;
  if (!day) return null;
  return { firstDay: day, lastDay: day, time: timeText ? parseGsbTime(stripHtml(timeText)) : null };
}

/**
 * Rows of one listing page, and whether there's a next page.
 * @param {string} html
 * @returns {{ rows: ListingRow[], hasMore: boolean }}
 */
export function parseListing(html) {
  /** @type {ListingRow[]} */
  const rows = [];
  // Each date group: <h2 class="view__content-title ...">Tuesday, November 17, 2026</h2> then rows.
  const groups = html.split(/<h2 class="view__content-title[^"]*"[^>]*>/).slice(1);
  for (const group of groups) {
    const headingDay = parseGsbDate(stripHtml(group.slice(0, group.indexOf('</h2>'))));
    const parts = group.split(/class="view__content-row\b/).slice(1);
    for (const part of parts) {
      const link = /<div\s+class="title">\s*<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/.exec(part);
      const plain = link ? null : /<div\s+class="title">([\s\S]*?)<\/div>/.exec(part);
      const title = cleanLine(link ? link[2] : plain?.[1], 120);
      if (!title) continue;
      const when = parseDateField(part, headingDay);
      if (!when) continue;
      const locationType = field(part, 'location-type');
      const summary = field(part, 'summary');
      rows.push({
        title,
        href: link ? decodeEntities(link[1]) : null,
        ...when,
        locationType: locationType ? collapse(stripHtml(locationType)) || null : null,
        summary: summary ? stripHtml(summary) || null : null,
      });
    }
  }
  return { rows, hasMore: /<a href="\?page=\d+"[^>]*title="Go to next page"/.test(html) };
}

/**
 * What an event page adds: time zone, venue, summary, and the date and time
 * as the page shows them.
 * @param {string} html
 */
export function parseEventPage(html) {
  const article = html.slice(Math.max(0, html.indexOf('<article')));
  const dateAt = article.indexOf('c-node-event__date');
  const when = dateAt >= 0 ? parseDateField(article.slice(dateAt), null) : null;
  const zone = /class="c-node-event__timezone"[^>]*>([^<]+)</.exec(article)?.[1]?.trim() ?? null;
  const address = /class="c-node-event__location-address"[\s\S]*?<p class="address"[^>]*>([\s\S]*?)<\/p>/.exec(article)?.[1] ?? '';
  const line1 = /class="address-line1"[^>]*>([^<]*)</.exec(address)?.[1];
  const org = /class="organization"[^>]*>([^<]*)</.exec(address)?.[1];
  const summary = field(article, 'c-node-event__summary');
  const title = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(article)?.[1];
  return {
    title: cleanLine(title, 120),
    when,
    zone,
    // "CEMEX Auditorium" over "Stanford University"; but "Stanford Graduate
    // School of Business" over a street address like "655 Knight Way".
    venue: cleanLine(line1 && !/^\s*\d/.test(line1) ? line1 : org || line1, 160),
    summary: summary ? stripHtml(summary) || null : null,
  };
}

// Offsets for the US zones the site labels times with. Pacific is converted
// with the real rules (pacificToUtc), so daylight saving is always right.
const FIXED_ZONES = /** @type {Record<string, number>} */ ({
  EST: -300, EDT: -240, CST: -360, CDT: -300, MST: -420, MDT: -360, UTC: 0, GMT: 0,
});

/**
 * UTC start and end for a row's (or page's) date and time.
 * - With a time: that time on the first day, in `zone` (Pacific by default).
 *   No end time means one hour.
 * - Without one: all day, Pacific midnight to midnight after the last day.
 * @param {{ firstDay: PlainDate, lastDay: PlainDate, time: ListingRow['time'] }} when
 * @param {string | null} zone
 * @returns {{ startsAt: Date, endsAt: Date } | null}
 */
export function toInstants({ firstDay, lastDay, time }, zone = null) {
  if (!time) return { startsAt: pacificMidnight(firstDay), endsAt: pacificMidnight(addDays(lastDay, 1)) };
  const z = (zone ?? 'PT').toUpperCase();
  /** @param {[number, number]} hm */
  const at = ([hour, minute]) => {
    if (z in FIXED_ZONES) {
      return new Date(Date.UTC(firstDay.year, firstDay.month - 1, firstDay.day, hour, minute) - FIXED_ZONES[z] * 60000);
    }
    if (!/^(PT|PST|PDT|PACIFIC)$/.test(z)) return null;
    return pacificToUtc({ ...firstDay, hour, minute });
  };
  const startsAt = at(time.start);
  if (!startsAt) return null;
  let endsAt = time.end ? at(time.end) : null;
  // "10:00pm – 1:00am": ends the next day.
  if (endsAt && endsAt <= startsAt) endsAt = new Date(endsAt.getTime() + 24 * 60 * 60 * 1000);
  return { startsAt, endsAt: endsAt ?? new Date(startsAt.getTime() + 60 * 60 * 1000) };
}

/**
 * A stable id for a row: the event page path, the off-site URL, or (for
 * academic calendar rows without a link) the date and title.
 * @param {ListingRow} row
 */
export function externalIdFor(row) {
  if (row.href) {
    const url = new URL(row.href, ORIGIN);
    return url.origin === ORIGIN ? url.pathname.replace(/\/$/, '') : url.toString();
  }
  const slug = row.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `calendar:${dateKey(row.firstDay)}:${slug}`;
}

/** @param {ListingRow} row */
function isGsbEventPage(row) {
  if (!row.href) return false;
  const url = new URL(row.href, ORIGIN);
  return url.origin === ORIGIN && url.pathname.startsWith('/events/');
}

/**
 * The row's own link when it's an https page on the GSB website, otherwise
 * null (no link, another site, or not https).
 * @param {ListingRow} row
 * @returns {string | null}
 */
export function rowLink(row) {
  if (!row.href) return null;
  try {
    return linkOnHost(new URL(row.href, ORIGIN).toString(), LINK_HOSTS);
  } catch {
    return null;
  }
}

/** True when the row has a link we won't show, so the event links to the listing. */
const linkReplaced = (/** @type {ListingRow} */ row) => row.href !== null && rowLink(row) === null;

/**
 * The event for a row, using the event page when there is one.
 * @param {ListingRow} row
 * @param {ReturnType<typeof parseEventPage> | null} page
 * @returns {ImportedEvent | null}
 */
export function rowToEvent(row, page = null) {
  const when = page?.when ?? row;
  const times = toInstants(when, page?.zone ?? null) ?? toInstants(row, null);
  if (!times) return null;
  const title = page?.title ?? row.title;
  const online = /online|virtual/i.test(row.locationType ?? '');
  return {
    source: 'gsb_site',
    externalId: externalIdFor(row),
    externalUrl: rowLink(row) ?? LISTING_URL,
    title,
    ...times,
    location: page?.venue ?? (online ? 'Online' : null),
    description: excerpt(page?.summary ?? row.summary),
    status: 'scheduled',
    category: categorize({ title, source: 'gsb_site' }).category,
  };
}

/**
 * Reads the listing (as far as the window goes) and the event pages needed.
 * `skip(title, startsAt)` says an event already came from another source, so
 * its page isn't fetched. It may be async (the runner waits for
 * events.stanford.edu to finish first).
 *
 * Caps (limits.js): at most gsbMaxListingPages listing pages; if the window
 * goes further, `coveredUntil` is the start of the last day read, and the
 * runner won't remove stored events from then on. At most gsbMaxEventPages
 * event pages; events after that come from the listing alone
 * (`listingOnly`).
 * @param {Pick<import('./http.js').PoliteClient, 'getText'>} client
 * @param {{
 *   now: Date,
 *   skip?: (title: string, startsAt: Date) => boolean | Promise<boolean>,
 *   limits?: Pick<typeof IMPORT_LIMITS, 'gsbMaxListingPages' | 'gsbMaxEventPages'>,
 * }} options
 */
export async function fetchGsbSite(client, { now, skip = () => false, limits = IMPORT_LIMITS }) {
  const window = importWindow(now);
  /** @type {ListingRow[]} */
  const rows = [];
  /** @type {Date | null} */
  let coveredUntil = null;
  for (let page = 0; ; page++) {
    const html = await client.getText(page === 0 ? LISTING_URL : `${LISTING_URL}?page=${page}`);
    const parsed = parseListing(html);
    rows.push(...parsed.rows);
    const last = parsed.rows.at(-1);
    if (!parsed.hasMore || !last || pacificMidnight(last.firstDay) >= window.end) break;
    if (page + 1 >= limits.gsbMaxListingPages) {
      // More listing pages in the window than we read: the last day read may be incomplete.
      coveredUntil = pacificMidnight(last.firstDay);
      break;
    }
  }

  /** @type {ImportedEvent[]} */
  const events = [];
  let duplicates = 0;
  let pagesRead = 0;
  let listingOnly = 0;
  let linksReplaced = 0;
  const seen = new Set();
  for (const row of rows) {
    const fromListing = rowToEvent(row);
    if (!fromListing) continue;
    // In the window: starts before its end, and hasn't ended before today.
    if (fromListing.startsAt >= window.end || fromListing.endsAt <= window.start) continue;
    if (seen.has(fromListing.externalId)) continue;
    seen.add(fromListing.externalId);
    if (await skip(fromListing.title, fromListing.startsAt)) { duplicates++; continue; }
    let event = fromListing;
    if (isGsbEventPage(row) && pagesRead >= limits.gsbMaxEventPages) {
      listingOnly++;
    } else if (isGsbEventPage(row)) {
      const html = await client.getText(new URL(/** @type {string} */ (row.href), ORIGIN).toString());
      pagesRead++;
      event = rowToEvent(row, parseEventPage(html)) ?? fromListing;
      if (await skip(event.title, event.startsAt)) { duplicates++; continue; }
    }
    if (linkReplaced(row)) linksReplaced++;
    events.push(event);
  }
  return { events, seen: rows.length, duplicates, pagesRead, listingOnly, linksReplaced, coveredUntil };
}
