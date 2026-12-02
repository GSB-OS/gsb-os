// Display formats for Rideshare, from the Formats table in
// design-system/voice-and-writing.md, matching lib/events/format.js so dates
// read the same across modules. Times are Pacific, without a time-zone label.
//
//   Date and time   Thu, Nov 12 · 6:00 pm
//   Day heading     Today / Tomorrow / Thu, Nov 12
//   Ride title      To SFO airport / From SJC airport / To Tahoe

import { addDaysKey, pacificDateKey } from './time.js';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Middle dot joining meta items, with spaces. */
export const SEP = ' · ';

const clockParts = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles',
  hourCycle: 'h23',
  hour: '2-digit',
  minute: '2-digit',
});

/**
 * "Thu, Nov 12" for a 'YYYY-MM-DD' Pacific date.
 * @param {string} key
 */
export function formatDateKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return `${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}, ${MONTHS[m - 1]} ${d}`;
}

/**
 * "Thu, Nov 12"
 * @param {Date} instant
 */
export function formatDate(instant) {
  return formatDateKey(pacificDateKey(instant));
}

/**
 * "6:00 pm", "12:30 am"
 * @param {Date} instant
 */
export function formatTime(instant) {
  /** @type {Record<string, number>} */
  const p = {};
  for (const { type, value } of clockParts.formatToParts(instant)) if (type !== 'literal') p[type] = Number(value);
  const h12 = p.hour % 12 === 0 ? 12 : p.hour % 12;
  return `${h12}:${String(p.minute).padStart(2, '0')} ${p.hour < 12 ? 'am' : 'pm'}`;
}

/**
 * "Thu, Nov 12 · 6:00 pm", plus "(±15 min)" when the ride is flexible.
 * @param {Date} instant
 * @param {number | null} [flexMinutes]
 */
export function formatWhen(instant, flexMinutes = null) {
  const base = `${formatDate(instant)}${SEP}${formatTime(instant)}`;
  return flexMinutes ? `${base} (±${flexMinutes} min)` : base;
}

/**
 * Heading for one day of the browse feed: "Today", "Tomorrow" or "Thu, Nov 12".
 * @param {string} key 'YYYY-MM-DD' Pacific
 * @param {Date} now
 */
export function dayHeading(key, now) {
  const today = pacificDateKey(now);
  if (key === today) return 'Today';
  if (key === addDaysKey(today, 1)) return 'Tomorrow';
  return formatDateKey(key);
}

/**
 * The ride's title on cards and its page.
 * @param {{ destination: string, airport: string | null, direction: string | null }} ride
 */
export function rideTitle(ride) {
  if (ride.direction === 'to_airport') return `To ${ride.airport} airport`;
  if (ride.direction === 'from_airport') return `From ${ride.airport} airport`;
  return `To ${ride.destination}`;
}

/**
 * Who's behind the ride: "Jordan L. driving" for an own-car ride, otherwise
 * "Posted by Jordan L.".
 * @param {{ organizerName: string, transport: string | null }} ride
 */
export function rideBy(ride) {
  return ride.transport === 'own_car' ? `${ride.organizerName} driving` : `Posted by ${ride.organizerName}`;
}

/** @type {Record<string, string>} */
export const TRANSPORT_LABELS = { rideshare: 'Uber or Lyft', own_car: 'Own car' };

/**
 * A mailto: link. Each address is percent-encoded, so an address containing
 * "?" or "&" can't add hidden recipients or headers (same issue as SA-29 in
 * Marketplace).
 * @param {string[]} emails
 * @param {{ subject?: string, body?: string }} [fields]
 */
export function mailto(emails, fields = {}) {
  const to = emails.map((e) => encodeURIComponent(e)).join(',');
  const query = [
    fields.subject && `subject=${encodeURIComponent(fields.subject)}`,
    // RFC 6068: line breaks in a mailto body are CRLF.
    fields.body && `body=${encodeURIComponent(fields.body.replace(/\r?\n/g, '\r\n'))}`,
  ].filter(Boolean);
  return query.length ? `mailto:${to}?${query.join('&')}` : `mailto:${to}`;
}

/**
 * The email "Email all riders" opens: the ride in the subject, and a starter
 * message asking everyone how they'd like to coordinate. Riders agree on a
 * WhatsApp group, texts or this thread among themselves, so GSB OS never
 * stores a phone number (CLAUDE.md hard rule 1).
 * @param {{ destination: string, airport: string | null, direction: string | null, departAt: Date }} ride
 * @param {string[]} emails the other riders
 */
export function emailAllRiders(ride, emails) {
  const what = `${rideTitle(ride)}${SEP}${formatWhen(ride.departAt)}`;
  const body = [
    'Hi all,',
    '',
    `We're in the same ride on GSB OS: ${what}.`,
    '',
    "How would you like to coordinate on the day? Reply all with what works for you, for example a WhatsApp group, a group text or this email thread.",
    '',
    "Anything you share here stays in this email. GSB OS doesn't see it or store it.",
  ].join('\n');
  return mailto(emails, { subject: what, body });
}
