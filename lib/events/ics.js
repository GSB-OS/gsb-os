// iCalendar (.ics, RFC 5545) for one event, for "Add to calendar".
//
// Pure functions, no dependencies. Times are written as Pacific wall-clock
// times with TZID=America/Los_Angeles plus a VTIMEZONE block, so calendar
// apps show the right local time on both sides of a daylight-saving change.
// Text is escaped (backslash, semicolon, comma, newline) and long lines are
// folded at 75 octets without splitting a UTF-8 character. Lines end in CRLF.
//
// All-day events (midnight to midnight Pacific, as imported ones are
// stored) are written as dates (VALUE=DATE, end exclusive).
//
// No organizer or attendee lines: names and emails stay out of the file.
// Title, times, location and description come from calendarFields(), the
// same data the Google Calendar and Outlook.com links use.

import { TIME_ZONE, pacificDate, utcToPacific } from './calendar.js';
import { calendarFields } from './calendar-links.js';

const CRLF = '\r\n';

// America/Los_Angeles rules in force since 2007: PDT from the 2nd Sunday of
// March, PST from the 1st Sunday of November, both at 2:00 am.
const VTIMEZONE = [
  'BEGIN:VTIMEZONE',
  `TZID:${TIME_ZONE}`,
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:-0800',
  'TZOFFSETTO:-0700',
  'TZNAME:PDT',
  'DTSTART:19700308T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:-0700',
  'TZOFFSETTO:-0800',
  'TZNAME:PST',
  'DTSTART:19701101T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
];

/**
 * @typedef {{
 *   id: number,
 *   title: string,
 *   description: string | null,
 *   location: string | null,
 *   startsAt: Date,
 *   endsAt: Date,
 *   status: 'scheduled' | 'cancelled',
 *   updatedAt?: Date,
 * }} IcsEvent
 */

/**
 * The .ics file for one event.
 * @param {IcsEvent} event
 * @param {{ url: string, now: Date }} options `url` is the event page's full URL
 * @returns {string}
 */
export function eventToIcs(event, { url, now }) {
  const f = calendarFields(event, { url });
  const when = f.allDay
    ? [`DTSTART;VALUE=DATE:${dateStamp(f.startsAt)}`, `DTEND;VALUE=DATE:${dateStamp(f.endsAt)}`]
    : [`DTSTART;TZID=${TIME_ZONE}:${pacificStamp(f.startsAt)}`, `DTEND;TZID=${TIME_ZONE}:${pacificStamp(f.endsAt)}`];
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//GSB OS//Events//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...VTIMEZONE,
    'BEGIN:VEVENT',
    `UID:event-${event.id}@gsb-os`,
    `DTSTAMP:${utcStamp(now)}`,
    ...(event.updatedAt ? [`LAST-MODIFIED:${utcStamp(event.updatedAt)}`] : []),
    ...when,
    `SUMMARY:${escapeText(f.title)}`,
    ...(f.location ? [`LOCATION:${escapeText(f.location)}`] : []),
    `DESCRIPTION:${escapeText(f.description)}`,
    `URL:${url}`,
    `STATUS:${event.status === 'cancelled' ? 'CANCELLED' : 'CONFIRMED'}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(foldLine).join(CRLF) + CRLF;
}

/**
 * RFC 5545 TEXT escaping: backslash, semicolon and comma get a backslash;
 * line breaks become "\n".
 * @param {string} text
 */
export function escapeText(text) {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

/**
 * Folds a content line to at most 75 octets per physical line; each
 * continuation starts with a space. Never splits a UTF-8 character.
 * @param {string} line
 */
export function foldLine(line) {
  const encoder = new TextEncoder();
  const parts = [];
  let current = '';
  let octets = 0;
  let limit = 75;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (octets + size > limit) {
      parts.push(current);
      current = '';
      octets = 0;
      limit = 74; // the leading space counts toward 75
    }
    current += char;
    octets += size;
  }
  parts.push(current);
  return parts.join(`${CRLF} `);
}

/**
 * A file name from the event title: "pickup-soccer.ics".
 * @param {string} title
 */
export function icsFileName(title) {
  const slug = title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
  return `${slug || 'event'}.ics`;
}

/** @param {Date} instant */
function pacificStamp(instant) {
  const p = utcToPacific(instant);
  return `${p.year}${pad(p.month)}${pad(p.day)}T${pad(p.hour)}${pad(p.minute)}${pad(p.second)}`;
}

/** @param {Date} instant */
function dateStamp(instant) {
  const d = pacificDate(instant);
  return `${d.year}${pad(d.month)}${pad(d.day)}`;
}

/** @param {Date} instant */
function utcStamp(instant) {
  return instant.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/** @param {number} n */
function pad(n) {
  return String(n).padStart(2, '0');
}
