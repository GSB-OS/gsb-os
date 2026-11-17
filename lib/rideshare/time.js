// Pacific-time helpers for the Rideshare module.
//
// Pure functions, no dependencies. Times are stored in UTC (timestamptz) and
// shown in Pacific time (America/Los_Angeles). This overlaps with
// lib/events/calendar.js; once that's on main, these can move to a shared
// helper (ask the team first).

export const TIME_ZONE = 'America/Los_Angeles';

const MINUTE_MS = 60 * 1000;

const partsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

/**
 * @param {Date} instant
 * @returns {{ year: number, month: number, day: number, hour: number, minute: number, second: number }}
 */
function pacificParts(instant) {
  /** @type {Record<string, number>} */
  const p = {};
  for (const { type, value } of partsFormatter.formatToParts(instant)) {
    if (type !== 'literal') p[type] = Number(value);
  }
  return { year: p.year, month: p.month, day: p.day, hour: p.hour, minute: p.minute, second: p.second };
}

/**
 * Pacific UTC offset in minutes at an instant: -480 (PST) or -420 (PDT).
 * @param {number} ms
 */
function offsetMinutes(ms) {
  const floored = Math.floor(ms / 1000) * 1000;
  const p = pacificParts(new Date(floored));
  const wallMs = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((wallMs - floored) / MINUTE_MS);
}

/**
 * Pacific calendar date of an instant, as 'YYYY-MM-DD'. Used to group the
 * browse feed by day.
 * @param {Date} instant
 * @returns {string}
 */
export function pacificDateKey(instant) {
  const p = pacificParts(instant);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/**
 * Read a `datetime-local` value ('YYYY-MM-DDTHH:mm') as Pacific time. Returns
 * null if it isn't a real date and time. A time in the spring-forward gap is
 * moved an hour later; a time in the fall-back hour is the earlier one.
 * @param {string} value
 * @returns {Date | null}
 */
export function parsePacificDateTimeLocal(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!m) return null;
  const [year, month, day, hour, minute] = m.slice(1).map(Number);
  const wallMs = Date.UTC(year, month - 1, day, hour, minute);
  const check = new Date(wallMs);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    hour > 23 ||
    minute > 59
  ) {
    return null;
  }
  // Try the offset an hour either side of the wall time (covers both DST
  // transitions) and keep the earliest instant that maps back to it.
  const candidates = [offsetMinutes(wallMs - 60 * MINUTE_MS), offsetMinutes(wallMs + 60 * MINUTE_MS)]
    .map((off) => wallMs - off * MINUTE_MS)
    .filter((ms) => offsetMinutes(ms) * MINUTE_MS + ms === wallMs)
    .sort((a, b) => a - b);
  if (candidates.length > 0) return new Date(candidates[0]);
  // Spring-forward gap: no instant has this wall time. Use the pre-gap offset.
  return new Date(wallMs - offsetMinutes(wallMs - 60 * MINUTE_MS) * MINUTE_MS);
}

const displayFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: TIME_ZONE,
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

/**
 * Date and time in the design system format, in Pacific time:
 * "Thu, Nov 12 · 6:00 pm".
 * @param {Date} instant
 * @returns {string}
 */
export function formatPacificDateTime(instant) {
  /** @type {Record<string, string>} */
  const p = {};
  for (const { type, value } of displayFormatter.formatToParts(instant)) p[type] = value;
  return `${p.weekday}, ${p.month} ${p.day} · ${p.hour}:${p.minute} ${p.dayPeriod.toLowerCase()}`;
}
