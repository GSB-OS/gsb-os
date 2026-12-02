// Display formats for the Events module, from the Formats table in
// design-system/voice-and-writing.md. Times are shown in Pacific time without
// a time-zone label.
//
//   Date            Thu, Nov 12
//   Date and time   Thu, Nov 12 · 6:00 pm
//   Time range      6:00–8:00 pm
//   Capacity        32 / 40 going · 5 on waitlist
//
// Built from utcToPacific() rather than Intl's 12-hour output, which differs
// between Node versions (narrow no-break spaces, "PM").

import { utcToPacific, weekdayMondayFirst } from './calendar.js';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Middle dot joining meta items, with spaces. */
export const SEP = ' · ';

/**
 * "Thu, Nov 12"
 * @param {Date} instant
 */
export function formatDate(instant) {
  const p = utcToPacific(instant);
  return `${WEEKDAYS[weekdayMondayFirst(p)]}, ${MONTHS[p.month - 1]} ${p.day}`;
}

/**
 * "6:00 pm"
 * @param {Date} instant
 */
export function formatTime(instant) {
  const { hour, minute } = utcToPacific(instant);
  return `${clock(hour, minute)} ${meridiem(hour)}`;
}

/**
 * "Thu, Nov 12 · 6:00 pm"
 * @param {Date} instant
 */
export function formatDateTime(instant) {
  return `${formatDate(instant)}${SEP}${formatTime(instant)}`;
}

/**
 * True for events that run from Pacific midnight to a later Pacific midnight,
 * which is how imported all-day events are stored.
 * @param {Date} startsAt
 * @param {Date} endsAt
 */
export function isAllDay(startsAt, endsAt) {
  const s = utcToPacific(startsAt);
  const e = utcToPacific(endsAt);
  return endsAt > startsAt && s.hour === 0 && s.minute === 0 && e.hour === 0 && e.minute === 0;
}

/**
 * When an event happens, with an en dash for the range:
 * - all day:     "Fri, Dec 4 · All day", "Fri, Nov 20–Sat, Nov 21"

 * - same am/pm:  "Thu, Nov 12 · 6:00–8:00 pm"
 * - across noon: "Sat, Nov 14 · 10:00 am–5:00 pm"
 * - two days:    "Fri, Nov 13 · 10:00 pm–Sat, Nov 14 · 1:00 am"
 * @param {Date} startsAt
 * @param {Date} endsAt
 */
export function formatEventWhen(startsAt, endsAt) {
  if (isAllDay(startsAt, endsAt)) {
    const lastDay = new Date(endsAt.getTime() - 1);
    return formatDate(startsAt) === formatDate(lastDay)
      ? `${formatDate(startsAt)}${SEP}All day`
      : `${formatDate(startsAt)}–${formatDate(lastDay)}`;
  }
  if (formatDate(startsAt) !== formatDate(endsAt)) {
    return `${formatDateTime(startsAt)}–${formatDateTime(endsAt)}`;
  }
  const s = utcToPacific(startsAt);
  const e = utcToPacific(endsAt);
  const start = meridiem(s.hour) === meridiem(e.hour) ? clock(s.hour, s.minute) : formatTime(startsAt);
  return `${formatDate(startsAt)}${SEP}${start}–${formatTime(endsAt)}`;
}

/**
 * Counts everyone can see:
 * - "32 / 40 going · 5 on waitlist"
 * - "2 / 2 going" (nobody waiting)
 * - "5 going" (no limit)
 * - "No one going yet" (no limit, no sign-ups)
 * @param {{ going: number, waitlist: number, capacity: number | null }} counts
 */
export function formatCapacity({ going, waitlist, capacity }) {
  let text;
  if (capacity === null) text = going === 0 ? 'No one going yet' : `${going} going`;
  else text = `${going} / ${capacity} going`;
  return waitlist > 0 ? `${text}${SEP}${waitlist} on waitlist` : text;
}

/** @param {number} hour @param {number} minute */
function clock(hour, minute) {
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')}`;
}

/** @param {number} hour */
function meridiem(hour) {
  return hour < 12 ? 'am' : 'pm';
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * A calendar date with no time: "Mon, Nov 9".
 * @param {import('./calendar.js').PlainDate} date
 */
export function formatPlainDate(date) {
  return `${WEEKDAYS[weekdayMondayFirst(date)]}, ${MONTHS[date.month - 1]} ${date.day}`;
}

/**
 * Month view heading: "November 2026".
 * @param {number} year
 * @param {number} month 1–12
 */
export function formatMonthYear(year, month) {
  return `${MONTH_NAMES[month - 1]} ${year}`;
}

/**
 * Week view heading, Monday to Sunday: "Nov 9–15, 2026", "Nov 30–Dec 6, 2026",
 * "Dec 28, 2026–Jan 3, 2027".
 * @param {import('./calendar.js').PlainDate} first
 * @param {import('./calendar.js').PlainDate} last
 */
export function formatWeekRange(first, last) {
  const a = `${MONTHS[first.month - 1]} ${first.day}`;
  if (first.year !== last.year) return `${a}, ${first.year}–${MONTHS[last.month - 1]} ${last.day}, ${last.year}`;
  const b = first.month === last.month ? `${last.day}` : `${MONTHS[last.month - 1]} ${last.day}`;
  return `${a}–${b}, ${last.year}`;
}

/** Greeting lines at the top of a blast ("Hi all,", "Dear MBA2s!"), skipped on cards. */
const GREETING = /^(hi|hello|hey|dear|greetings|good (morning|afternoon|evening))\b.{0,30}[,!]$/i;

/**
 * The first line of a description, for event cards, so "LPF" says what it is
 * without a click (user test, Dec 2). Skips a greeting line. At most 140
 * characters, cut at a word. Null when there's nothing to show.
 * @param {string | null | undefined} description
 * @returns {string | null}
 */
export function cardSummary(description) {
  const lines = (description ?? '').split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const line = lines.find((l) => !GREETING.test(l));
  if (!line) return null;
  if (line.length <= 140) return line;
  const cut = line.slice(0, 140);
  const space = cut.lastIndexOf(' ');
  return `${(space > 80 ? cut.slice(0, space) : cut).replace(/[\s,;:.\u2013-]+$/, '')}…`;
}

/**
 * When sign-ups close: "Wed, Jan 13 · 5:00 pm", or just the date when it's
 * the end of the day (11:59 pm, the default for a date with no time).
 * @param {Date} deadline
 */
export function formatDeadline(deadline) {
  const { hour, minute } = utcToPacific(deadline);
  return hour === 23 && minute === 59 ? formatDate(deadline) : formatDateTime(deadline);
}

/**
 * The deadline line on an event card: "Sign up by Wed, Jan 13", or
 * "Sign-ups closed" once it has passed. Null when there's no deadline.
 * @param {Date | null} deadline
 * @param {Date} now
 * @returns {{ text: string, closed: boolean } | null}
 */
export function deadlineLine(deadline, now) {
  if (!deadline) return null;
  return deadline <= now ? { text: 'Sign-ups closed', closed: true } : { text: `Sign up by ${formatDeadline(deadline)}`, closed: false };
}
