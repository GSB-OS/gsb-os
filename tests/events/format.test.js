import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  formatDate,
  formatTime,
  formatDateTime,
  formatEventWhen,
  formatCapacity,
  cardSummary,
  deadlineLine,
  formatDeadline,
} from '../../lib/events/format.js';
import { pacificToUtc } from '../../lib/events/calendar.js';

/** Pacific wall-clock time as a UTC Date. */
const at = (year, month, day, hour, minute = 0) => pacificToUtc({ year, month, day, hour, minute });

describe('dates and times (writing guide Formats table)', () => {
  test('date: "Thu, Nov 12"', () => {
    assert.equal(formatDate(at(2026, 11, 12, 18)), 'Thu, Nov 12');
  });

  test('date is the Pacific date, not the UTC one', () => {
    // 11:30 pm Pacific on Thu is already Friday in UTC.
    assert.equal(formatDate(at(2026, 11, 12, 23, 30)), 'Thu, Nov 12');
  });

  test('date and time: "Thu, Nov 12 · 6:00 pm"', () => {
    assert.equal(formatDateTime(at(2026, 11, 12, 18)), 'Thu, Nov 12 · 6:00 pm');
  });

  test('12-hour clock, lower-case am/pm, no leading zero', () => {
    assert.equal(formatTime(at(2026, 11, 12, 0)), '12:00 am');
    assert.equal(formatTime(at(2026, 11, 12, 9, 5)), '9:05 am');
    assert.equal(formatTime(at(2026, 11, 12, 12)), '12:00 pm');
    assert.equal(formatTime(at(2026, 11, 12, 23, 59)), '11:59 pm');
  });

  test('summer dates use daylight time', () => {
    assert.equal(formatDateTime(at(2027, 7, 4, 21)), 'Sun, Jul 4 · 9:00 pm');
  });
});

describe('formatEventWhen', () => {
  test('same am/pm: "Thu, Nov 12 · 6:00–8:00 pm"', () => {
    assert.equal(formatEventWhen(at(2026, 11, 12, 18), at(2026, 11, 12, 20)), 'Thu, Nov 12 · 6:00–8:00 pm');
  });

  test('noon to 1 pm', () => {
    assert.equal(formatEventWhen(at(2026, 11, 17, 12), at(2026, 11, 17, 13)), 'Tue, Nov 17 · 12:00–1:00 pm');
  });

  test('across noon keeps both am and pm', () => {
    assert.equal(formatEventWhen(at(2026, 11, 14, 10), at(2026, 11, 14, 17)), 'Sat, Nov 14 · 10:00 am–5:00 pm');
  });

  test('across midnight shows both dates', () => {
    assert.equal(
      formatEventWhen(at(2026, 11, 13, 22), at(2026, 11, 14, 1)),
      'Fri, Nov 13 · 10:00 pm–Sat, Nov 14 · 1:00 am',
    );
  });

  test('uses an en dash and a middle dot, never a hyphen', () => {
    const text = formatEventWhen(at(2026, 11, 12, 16), at(2026, 11, 12, 17, 30));
    assert.equal(text, 'Thu, Nov 12 · 4:00–5:30 pm');
    assert.doesNotMatch(text, /-/);
  });
});

describe('formatCapacity', () => {
  test('"32 / 40 going · 5 on waitlist"', () => {
    assert.equal(formatCapacity({ going: 32, waitlist: 5, capacity: 40 }), '32 / 40 going · 5 on waitlist');
  });

  test('no waitlist part when nobody is waiting', () => {
    assert.equal(formatCapacity({ going: 2, waitlist: 0, capacity: 2 }), '2 / 2 going');
    assert.equal(formatCapacity({ going: 0, waitlist: 0, capacity: 40 }), '0 / 40 going');
  });

  test('no limit', () => {
    assert.equal(formatCapacity({ going: 5, waitlist: 0, capacity: null }), '5 going');
    assert.equal(formatCapacity({ going: 0, waitlist: 0, capacity: null }), 'No one going yet');
  });
});

import { formatPlainDate, formatMonthYear, formatWeekRange } from '../../lib/events/format.js';

describe('calendar headings', () => {
  test('plain date: "Mon, Nov 9"', () => {
    assert.equal(formatPlainDate({ year: 2026, month: 11, day: 9 }), 'Mon, Nov 9');
  });

  test('month: "November 2026"', () => {
    assert.equal(formatMonthYear(2026, 11), 'November 2026');
  });

  test('week ranges with an en dash, across months and years', () => {
    assert.equal(formatWeekRange({ year: 2026, month: 11, day: 9 }, { year: 2026, month: 11, day: 15 }), 'Nov 9–15, 2026');
    assert.equal(formatWeekRange({ year: 2026, month: 11, day: 30 }, { year: 2026, month: 12, day: 6 }), 'Nov 30–Dec 6, 2026');
    assert.equal(
      formatWeekRange({ year: 2026, month: 12, day: 28 }, { year: 2027, month: 1, day: 3 }),
      'Dec 28, 2026–Jan 3, 2027',
    );
  });
});

describe('all-day events (imported)', () => {
  test('midnight to midnight Pacific reads as all day', async () => {
    const { formatEventWhen, isAllDay } = await import('../../lib/events/format.js');
    const day = new Date('2026-12-04T08:00:00Z'); // Fri, Dec 4, midnight PST
    const next = new Date('2026-12-05T08:00:00Z');
    assert.equal(isAllDay(day, next), true);
    assert.equal(formatEventWhen(day, next), 'Fri, Dec 4 · All day');
    assert.equal(formatEventWhen(new Date('2026-11-20T08:00:00Z'), new Date('2026-11-22T08:00:00Z')), 'Fri, Nov 20–Sat, Nov 21');
    assert.equal(isAllDay(day, new Date('2026-12-04T09:00:00Z')), false);
  });
});

describe('cardSummary (the first line of a description, on event cards)', () => {
  test('the first line that is not a greeting, with spaces tidied', () => {
    assert.equal(cardSummary('Hi all,\n\nLiquidity Pool Friday:  drinks and music\nin Town Square.'), 'Liquidity Pool Friday: drinks and music');
    assert.equal(cardSummary('Dear MBA2s!\r\nRSVP on Partiful.'), 'RSVP on Partiful.');
    assert.equal(cardSummary('Hello world tour: a talk on global markets'), 'Hello world tour: a talk on global markets');
  });

  test('long lines are cut at a word, with an ellipsis', () => {
    const long = 'Join us for an evening with founders who built companies out of the GSB, followed by dinner and small-group conversations about raising a seed round.';
    const out = cardSummary(long);
    assert.ok(out.length <= 141, out);
    assert.ok(out.endsWith('…'));
    assert.ok(long.startsWith(out.slice(0, -1)));
    assert.ok(!/\s…$/.test(out));
  });

  test('nothing to show: null', () => {
    assert.equal(cardSummary(null), null);
    assert.equal(cardSummary(undefined), null);
    assert.equal(cardSummary('  \n \n'), null);
    assert.equal(cardSummary('Hi all,'), null);
  });
});

describe('sign-up deadlines', () => {
  test('the date alone at the end of the day, otherwise the date and time', () => {
    assert.equal(formatDeadline(at(2027, 1, 13, 23, 59)), 'Wed, Jan 13');
    assert.equal(formatDeadline(at(2027, 1, 13, 17)), 'Wed, Jan 13 · 5:00 pm');
  });

  test('the card line: open, closed, or none', () => {
    const now = at(2027, 1, 10, 12);
    assert.deepEqual(deadlineLine(at(2027, 1, 13, 23, 59), now), { text: 'Sign up by Wed, Jan 13', closed: false });
    assert.deepEqual(deadlineLine(at(2027, 1, 9, 17), now), { text: 'Sign-ups closed', closed: true });
    assert.equal(deadlineLine(null, now), null);
  });
});
