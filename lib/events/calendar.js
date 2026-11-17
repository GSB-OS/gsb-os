// Calendar and Pacific-time helpers for the Events module.
//
// Pure functions, no dependencies. Times are stored in UTC (timestamptz) and
// shown in Pacific time (America/Los_Angeles), including across daylight
// saving changes. Weeks start on Monday.

export const TIME_ZONE = 'America/Los_Angeles';

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

/**
 * A calendar date with no time zone. `month` is 1–12.
 * @typedef {{ year: number, month: number, day: number }} PlainDate
 */

/**
 * A wall-clock date and time in Pacific time. `month` is 1–12, `hour` 0–23.
 * @typedef {PlainDate & { hour: number, minute: number, second?: number }} PacificDateTime
 */

/**
 * One cell of a month grid.
 * @typedef {PlainDate & { inMonth: boolean, key: string }} GridDay
 */

/**
 * How to resolve a Pacific wall-clock time that doesn't exist (spring forward
 * gap) or happens twice (fall back overlap).
 * - 'compatible': gap → shift later by the gap length; overlap → earlier one.
 * - 'earlier' / 'later': pick that instant in both cases.
 * - 'reject': throw a RangeError.
 * @typedef {'compatible' | 'earlier' | 'later' | 'reject'} Disambiguation
 */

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
 * Pacific wall-clock time of a UTC instant.
 * @param {Date} instant
 * @returns {Required<PacificDateTime>}
 */
export function utcToPacific(instant) {
  assertValidDate(instant);
  /** @type {Record<string, number>} */
  const p = {};
  for (const { type, value } of partsFormatter.formatToParts(instant)) {
    if (type !== 'literal') p[type] = Number(value);
  }
  return {
    year: p.year,
    month: p.month,
    day: p.day,
    hour: p.hour,
    minute: p.minute,
    second: p.second,
  };
}

/**
 * Pacific UTC offset in minutes at an instant: -480 (PST) or -420 (PDT).
 * @param {Date | number} instant
 * @returns {number}
 */
export function pacificOffsetMinutes(instant) {
  const ms = typeof instant === 'number' ? instant : instant.getTime();
  const floored = Math.floor(ms / 1000) * 1000; // formatter drops milliseconds
  const p = utcToPacific(new Date(floored));
  const wallMs = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((wallMs - floored) / MINUTE_MS);
}

/**
 * UTC instant of a Pacific wall-clock time.
 * @param {PacificDateTime} local
 * @param {{ disambiguation?: Disambiguation }} [options]
 * @returns {Date}
 */
export function pacificToUtc(local, { disambiguation = 'compatible' } = {}) {
  const wallMs = Date.UTC(
    local.year,
    local.month - 1,
    local.day,
    local.hour,
    local.minute,
    local.second ?? 0,
  );
  if (Number.isNaN(wallMs)) throw new RangeError('Invalid Pacific date/time');

  // Offsets in force a day either side. Pacific transitions are months apart,
  // so these are the only two offsets that can apply to this wall time.
  const before = pacificOffsetMinutes(wallMs - DAY_MS);
  const after = pacificOffsetMinutes(wallMs + DAY_MS);
  const candidates = [...new Set([before, after])]
    .map((offset) => wallMs - offset * MINUTE_MS)
    .filter((t) => wallMs - pacificOffsetMinutes(t) * MINUTE_MS === t)
    .sort((a, b) => a - b);

  if (candidates.length === 1) return new Date(candidates[0]);

  if (candidates.length === 2) {
    // Fall back: the wall time happens twice.
    if (disambiguation === 'reject') {
      throw new RangeError('That time happens twice when clocks fall back');
    }
    return new Date(disambiguation === 'later' ? candidates[1] : candidates[0]);
  }

  // Spring forward: the wall time doesn't exist.
  if (disambiguation === 'reject') {
    throw new RangeError("That time doesn't exist when clocks spring forward");
  }
  // Read with the pre-gap offset, 02:30 lands at 03:30 (later); with the
  // post-gap offset it lands at 01:30 (earlier).
  const offset = disambiguation === 'earlier' ? after : before;
  return new Date(wallMs - offset * MINUTE_MS);
}

/**
 * 'YYYY-MM-DD' for a plain date.
 * @param {PlainDate} date
 * @returns {string}
 */
export function dateKey({ year, month, day }) {
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
}

/**
 * Pacific calendar date of a UTC instant, as 'YYYY-MM-DD'. Use this to put an
 * event into the right calendar cell.
 * @param {Date} instant
 * @returns {string}
 */
export function pacificDateKey(instant) {
  return dateKey(utcToPacific(instant));
}

/**
 * Pacific calendar date of a UTC instant.
 * @param {Date} instant
 * @returns {PlainDate}
 */
export function pacificDate(instant) {
  const { year, month, day } = utcToPacific(instant);
  return { year, month, day };
}

/**
 * Add days to a plain date (calendar arithmetic, no time zones).
 * @param {PlainDate} date
 * @param {number} days
 * @returns {PlainDate}
 */
export function addDays(date, days) {
  const d = new Date(Date.UTC(date.year, date.month - 1, date.day + days));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

/**
 * Day of week, Monday = 0 … Sunday = 6.
 * @param {PlainDate} date
 * @returns {number}
 */
export function weekdayMondayFirst(date) {
  const sundayFirst = new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay();
  return (sundayFirst + 6) % 7;
}

/**
 * Month view: whole weeks (Monday to Sunday) covering the month, including
 * the trailing days of the previous month and leading days of the next.
 * Returns 4 to 6 rows depending on the month.
 * @param {number} year
 * @param {number} month 1–12
 * @returns {GridDay[][]}
 */
export function monthGrid(year, month) {
  assertMonth(year, month);
  const first = { year, month, day: 1 };
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const last = { year, month, day: lastDay };

  let cursor = addDays(first, -weekdayMondayFirst(first));
  const end = addDays(last, 6 - weekdayMondayFirst(last));
  const endKey = dateKey(end);

  /** @type {GridDay[][]} */
  const weeks = [];
  for (;;) {
    /** @type {GridDay[]} */
    const week = [];
    for (let i = 0; i < 7; i++) {
      week.push({ ...cursor, inMonth: cursor.month === month, key: dateKey(cursor) });
      cursor = addDays(cursor, 1);
    }
    weeks.push(week);
    if (week[6].key === endKey) return weeks;
  }
}

/**
 * UTC bounds of a month grid, for querying the events it shows:
 * `starts_at >= start and starts_at < end`.
 * @param {number} year
 * @param {number} month 1–12
 * @returns {{ start: Date, end: Date }}
 */
export function monthGridRange(year, month) {
  const weeks = monthGrid(year, month);
  const firstDay = weeks[0][0];
  const lastDay = weeks[weeks.length - 1][6];
  return {
    start: pacificMidnight(firstDay),
    end: pacificMidnight(addDays(lastDay, 1)),
  };
}

/**
 * Week view: the Monday-to-Sunday week containing `date`, with UTC bounds
 * (`end` is exclusive: the following Monday at Pacific midnight). A week that
 * contains a DST change is 167 or 169 hours long.
 * @param {PlainDate} date
 * @returns {{ days: PlainDate[], start: Date, end: Date }}
 */
export function weekRange(date) {
  const monday = addDays(date, -weekdayMondayFirst(date));
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  return {
    days,
    start: pacificMidnight(monday),
    end: pacificMidnight(addDays(monday, 7)),
  };
}

/**
 * UTC bounds of the Pacific days from `date` through `date + days - 1`.
 * `dayRange(today, 8)` is today plus the next 7 days.
 * @param {PlainDate} date
 * @param {number} days
 * @returns {{ start: Date, end: Date }}
 */
export function dayRange(date, days) {
  return { start: pacificMidnight(date), end: pacificMidnight(addDays(date, days)) };
}

/**
 * UTC instant of Pacific midnight at the start of a date.
 * @param {PlainDate} date
 * @returns {Date}
 */
export function pacificMidnight(date) {
  return pacificToUtc({ ...date, hour: 0, minute: 0 });
}

/**
 * Parse a `?date=YYYY-MM` query parameter. Returns null if invalid.
 * @param {unknown} value
 * @returns {{ year: number, month: number } | null}
 */
export function parseMonthParam(value) {
  if (typeof value !== 'string') return null;
  const m = /^(\d{4})-(\d{2})$/.exec(value);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  return month >= 1 && month <= 12 ? { year, month } : null;
}

/**
 * Parse a `?date=YYYY-MM-DD` query parameter. Returns null if invalid
 * (including impossible dates like 2026-02-30).
 * @param {unknown} value
 * @returns {PlainDate | null}
 */
export function parseDateParam(value) {
  if (typeof value !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const date = { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
  return dateKey(addDays(date, 0)) === value ? date : null;
}

/**
 * Parse an `<input type="datetime-local">` value ('YYYY-MM-DDTHH:mm', optional
 * ':ss'), read as Pacific time. Returns null if malformed.
 * @param {unknown} value
 * @returns {PacificDateTime | null}
 */
export function parseDateTimeLocal(value) {
  if (typeof value !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
  if (!m) return null;
  const date = parseDateParam(`${m[1]}-${m[2]}-${m[3]}`);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = m[6] ? Number(m[6]) : 0;
  if (!date || hour > 23 || minute > 59 || second > 59) return null;
  return { ...date, hour, minute, second };
}

/**
 * Groups items by the Pacific date they start on, as 'YYYY-MM-DD', keeping
 * their order. Use it to put events into calendar cells.
 * @template {{ startsAt: Date }} T
 * @param {T[]} items
 * @returns {Map<string, T[]>}
 */
export function groupByPacificDay(items) {
  /** @type {Map<string, T[]>} */
  const days = new Map();
  for (const item of items) {
    const key = pacificDateKey(item.startsAt);
    const list = days.get(key);
    if (list) list.push(item);
    else days.set(key, [item]);
  }
  return days;
}

/**
 * A UTC instant as an `<input type="datetime-local">` value in Pacific time
 * ('YYYY-MM-DDTHH:mm'), for filling in the edit form. The inverse of
 * parseDateTimeLocal() + pacificToUtc().
 * @param {Date} instant
 * @returns {string}
 */
export function toDateTimeLocal(instant) {
  const p = utcToPacific(instant);
  return `${dateKey(p)}T${pad2(p.hour)}:${pad2(p.minute)}`;
}

/** @param {number} n */
function pad2(n) {
  return String(n).padStart(2, '0');
}

/** @param {Date} d */
function assertValidDate(d) {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) {
    throw new TypeError('Expected a valid Date');
  }
}

/** @param {number} year @param {number} month */
function assertMonth(year, month) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    throw new RangeError('Expected a year and a month from 1 to 12');
  }
}
