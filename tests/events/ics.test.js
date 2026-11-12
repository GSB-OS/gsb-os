// The .ics file for "Add to calendar" (RFC 5545).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { eventToIcs, escapeText, foldLine, icsFileName } from '../../lib/events/ics.js';
import { pacificToUtc } from '../../lib/events/calendar.js';

const pt = (year, month, day, hour, minute = 0) => pacificToUtc({ year, month, day, hour, minute });
const NOW = new Date('2026-11-09T20:00:00Z');
const URL_ = 'http://localhost:3000/events/7';

const base = {
  id: 7,
  title: 'Finance core review session',
  description: 'Group review before the midterm. Bring your questions on problem sets 3–5.',
  location: 'Knight Management Center, room 102',
  startsAt: pt(2026, 11, 12, 18),
  endsAt: pt(2026, 11, 12, 20),
  status: 'scheduled',
};

/** Undo folding, then split into content lines. */
const unfold = (ics) => ics.replace(/\r\n /g, '').split('\r\n').filter(Boolean);
/** A property of the VEVENT (not of the VTIMEZONE, which has its own DTSTART). */
const prop = (ics, name) => {
  const lines = unfold(ics);
  const vevent = lines.slice(lines.indexOf('BEGIN:VEVENT'), lines.indexOf('END:VEVENT'));
  return vevent.find((l) => l.startsWith(name + ':') || l.startsWith(name + ';'));
};

describe('eventToIcs', () => {
  const ics = eventToIcs(base, { url: URL_, now: NOW });

  test('one VCALENDAR with a VTIMEZONE and one VEVENT, CRLF line endings', () => {
    const lines = unfold(ics);
    assert.equal(lines[0], 'BEGIN:VCALENDAR');
    assert.equal(lines.at(-1), 'END:VCALENDAR');
    assert.ok(ics.endsWith('\r\n'));
    assert.doesNotMatch(ics.replace(/\r\n/g, ''), /[\r\n]/, 'no bare CR or LF');
    for (const name of ['VTIMEZONE', 'VEVENT', 'DAYLIGHT', 'STANDARD']) {
      assert.equal(lines.filter((l) => l === `BEGIN:${name}`).length, 1, name);
      assert.equal(lines.filter((l) => l === `END:${name}`).length, 1, name);
    }
    for (const required of ['VERSION:2.0', 'PRODID:-//GSB OS//Events//EN', 'TZID:America/Los_Angeles']) {
      assert.ok(lines.includes(required), required);
    }
  });

  test('times are Pacific wall-clock times with a TZID', () => {
    assert.equal(prop(ics, 'DTSTART'), 'DTSTART;TZID=America/Los_Angeles:20261112T180000');
    assert.equal(prop(ics, 'DTEND'), 'DTEND;TZID=America/Los_Angeles:20261112T200000');
    assert.equal(prop(ics, 'DTSTAMP'), 'DTSTAMP:20261109T200000Z');
  });

  test('summer events keep their local time too (daylight time)', () => {
    const summer = eventToIcs({ ...base, startsAt: pt(2027, 7, 4, 21), endsAt: pt(2027, 7, 4, 23) }, { url: URL_, now: NOW });
    assert.equal(prop(summer, 'DTSTART'), 'DTSTART;TZID=America/Los_Angeles:20270704T210000');
  });

  test('a stable UID, the event page URL, and the status', () => {
    assert.equal(prop(ics, 'UID'), 'UID:event-7@gsb-os');
    assert.equal(prop(ics, 'URL'), `URL:${URL_}`);
    assert.equal(prop(ics, 'STATUS'), 'STATUS:CONFIRMED');
    const off = eventToIcs({ ...base, status: 'cancelled' }, { url: URL_, now: NOW });
    assert.equal(prop(off, 'STATUS'), 'STATUS:CANCELLED');
  });

  test('summary, location and description are escaped', () => {
    assert.equal(prop(ics, 'LOCATION'), 'LOCATION:Knight Management Center\\, room 102');
    const semi = eventToIcs({ ...base, location: 'Room 1; floor 2' }, { url: URL_, now: NOW });
    assert.equal(prop(semi, 'LOCATION'), 'LOCATION:Room 1' + String.fromCharCode(92) + '; floor 2');
    assert.equal(
      prop(ics, 'DESCRIPTION'),
      `DESCRIPTION:Group review before the midterm. Bring your questions on problem sets 3–5.\\n\\nEvent page: ${URL_}`,
    );
  });

  test('no location or description: those lines are left out or minimal', () => {
    const bare = eventToIcs({ ...base, location: null, description: null }, { url: URL_, now: NOW });
    assert.equal(prop(bare, 'LOCATION'), undefined);
    assert.equal(prop(bare, 'DESCRIPTION'), `DESCRIPTION:Event page: ${URL_}`);
  });

  test('no names or email addresses in the file', () => {
    assert.doesNotMatch(ics, /ORGANIZER|ATTENDEE|@stanford\.edu/);
  });

  test('every physical line is at most 75 octets', () => {
    const long = eventToIcs({ ...base, description: 'Café ☕ '.repeat(60) }, { url: URL_, now: NOW });
    for (const line of long.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  });
});

describe('escapeText', () => {
  test('each special character gets exactly one backslash before it (counted, not typed)', () => {
    const BS = String.fromCharCode(92);
    assert.equal(escapeText(';'), BS + ';');
    assert.equal(escapeText(','), BS + ',');
    assert.equal(escapeText(BS), BS + BS);
    assert.equal(escapeText('\n'), BS + 'n');
  });

  test('backslash, semicolon, comma and line breaks', () => {
    assert.equal(escapeText('a\\b; c, d\ne\r\nf'), 'a\\\\b\\; c\\, d\\ne\\nf');
  });
});

describe('foldLine', () => {
  test('short lines are untouched', () => {
    assert.equal(foldLine('SUMMARY:Pickup soccer'), 'SUMMARY:Pickup soccer');
  });

  test('folds at 75 octets and unfolds back to the original', () => {
    const line = 'DESCRIPTION:' + 'x'.repeat(200);
    const folded = foldLine(line);
    assert.ok(folded.split('\r\n').every((l) => l.length <= 75));
    assert.equal(folded.replace(/\r\n /g, ''), line);
  });

  test('never splits a multi-byte character', () => {
    const line = 'SUMMARY:' + 'é☕'.repeat(40);
    const folded = foldLine(line);
    for (const part of folded.split('\r\n')) {
      assert.ok(new TextEncoder().encode(part).length <= 75);
      assert.doesNotMatch(part, /�/);
    }
    assert.equal(folded.replace(/\r\n /g, ''), line);
  });
});

describe('icsFileName', () => {
  test('a slug from the title', () => {
    assert.equal(icsFileName('Pickup soccer'), 'pickup-soccer.ics');
    assert.equal(icsFileName('Café & wine: tasting!'), 'cafe-wine-tasting.ics');
    assert.equal(icsFileName('☕☕'), 'event.ics');
  });
});
