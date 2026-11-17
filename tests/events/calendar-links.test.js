// Google Calendar and Outlook.com "add event" links (lib/events/calendar-links.js),
// and that the .ics file uses the same data.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  calendarFields, googleCalendarUrl, LINK_DESCRIPTION_MAX, outlookCalendarUrl,
} from '../../lib/events/calendar-links.js';
import { eventToIcs } from '../../lib/events/ics.js';

const PAGE = 'https://gsb-os.example/events/7';

const timed = {
  id: 7,
  title: 'Finance core review session',
  description: 'Group review before the midterm.',
  location: 'Knight Management Center, room 102',
  startsAt: new Date('2026-11-13T02:00:00Z'), // Thu, Nov 12 · 6:00 pm PST
  endsAt: new Date('2026-11-13T04:00:00Z'),
  status: 'scheduled',
};

/** The query of a link as a map (decoded). */
const query = (url) => Object.fromEntries(new URL(url).searchParams);

describe('Google Calendar link', () => {
  test('timed event: Pacific wall-clock times with the time zone named', () => {
    const url = googleCalendarUrl(timed, { url: PAGE });
    assert.ok(url.startsWith('https://calendar.google.com/calendar/render?action=TEMPLATE&'));
    assert.deepEqual(query(url), {
      action: 'TEMPLATE',
      text: 'Finance core review session',
      dates: '20261112T180000/20261112T200000',
      ctz: 'America/Los_Angeles',
      location: 'Knight Management Center, room 102',
      details: `Group review before the midterm.\n\nEvent page: ${PAGE}`,
    });
  });

  test('summer time: the same wall clock, not shifted by the offset', () => {
    const july = { ...timed, startsAt: new Date('2027-07-01T01:00:00Z'), endsAt: new Date('2027-07-01T02:00:00Z') };
    assert.equal(query(googleCalendarUrl(july, { url: PAGE })).dates, '20270630T180000/20270630T190000');
  });

  test('all-day and multi-day events: dates only, end exclusive, no time zone', () => {
    const oneDay = { ...timed, startsAt: new Date('2026-12-04T08:00:00Z'), endsAt: new Date('2026-12-05T08:00:00Z') };
    const q1 = query(googleCalendarUrl(oneDay, { url: PAGE }));
    assert.equal(q1.dates, '20261204/20261205');
    assert.equal(q1.ctz, undefined);
    const twoDays = { ...timed, startsAt: new Date('2026-11-20T08:00:00Z'), endsAt: new Date('2026-11-22T08:00:00Z') };
    assert.equal(query(googleCalendarUrl(twoDays, { url: PAGE })).dates, '20261120/20261122');
    // Timed but crossing midnight stays timed.
    const late = { ...timed, startsAt: new Date('2026-11-21T06:00:00Z'), endsAt: new Date('2026-11-21T09:00:00Z') };
    assert.equal(query(googleCalendarUrl(late, { url: PAGE })).dates, '20261120T220000/20261121T010000');
  });

  test('escapes everything: &, #, +, quotes, line breaks, accents, emoji', () => {
    const tricky = {
      ...timed,
      title: 'Q&A #2: "Pricing" + more 🌿 — café',
      location: 'Room 102 & 103?',
      description: 'Line one\nLine two & three = 100%',
    };
    const url = googleCalendarUrl(tricky, { url: PAGE });
    assert.doesNotMatch(url.slice(url.indexOf('?') + 1), /[ #"+\n]|&(?![a-z]+=)/i, 'only & between parameters');
    assert.match(url, /text=Q%26A%20%232%3A%20%22Pricing%22%20%2B%20more%20/); // spaces as %20, never +
    const q = query(url);
    assert.equal(q.text, tricky.title);
    assert.equal(q.location, tricky.location);
    assert.equal(q.details, `Line one\nLine two & three = 100%\n\nEvent page: ${PAGE}`);
  });

  test('no location: no location parameter; no description: just the link back', () => {
    const q = query(googleCalendarUrl({ ...timed, location: null, description: null }, { url: PAGE }));
    assert.equal('location' in q, false);
    assert.equal(q.details, `Event page: ${PAGE}`);
  });

  test('long descriptions are cut short at a word, and the link back is kept', () => {
    const long = { ...timed, description: 'word '.repeat(400) };
    const details = query(googleCalendarUrl(long, { url: PAGE })).details;
    const [text, link] = details.split('\n\n');
    assert.ok(text.length <= LINK_DESCRIPTION_MAX, `${text.length}`);
    assert.ok(text.endsWith('word…'));
    assert.equal(link, `Event page: ${PAGE}`);
  });
});

describe('Outlook.com link', () => {
  test('timed event: ISO times with the Pacific offset for that date', () => {
    const url = outlookCalendarUrl(timed, { url: PAGE });
    assert.ok(url.startsWith('https://outlook.live.com/calendar/0/action/compose?'));
    assert.deepEqual(query(url), {
      path: '/calendar/action/compose',
      rru: 'addevent',
      subject: 'Finance core review session',
      startdt: '2026-11-12T18:00:00-08:00',
      enddt: '2026-11-12T20:00:00-08:00',
      location: 'Knight Management Center, room 102',
      body: `Group review before the midterm.\n\nEvent page: ${PAGE}`,
    });
    const july = { ...timed, startsAt: new Date('2027-07-01T01:00:00Z'), endsAt: new Date('2027-07-01T02:00:00Z') };
    assert.equal(query(outlookCalendarUrl(july, { url: PAGE })).startdt, '2027-06-30T18:00:00-07:00');
  });

  test('a time on the day clocks fall back gets the offset in force then', () => {
    // Sun, Nov 1, 2026: 12:30 am PDT, then 3:00 am PST.
    const e = { ...timed, startsAt: new Date('2026-11-01T07:30:00Z'), endsAt: new Date('2026-11-01T11:00:00Z') };
    const q = query(outlookCalendarUrl(e, { url: PAGE }));
    assert.equal(q.startdt, '2026-11-01T00:30:00-07:00');
    assert.equal(q.enddt, '2026-11-01T03:00:00-08:00');
  });

  test('all-day and multi-day events: allday=true and dates, end exclusive', () => {
    const twoDays = { ...timed, startsAt: new Date('2026-11-20T08:00:00Z'), endsAt: new Date('2026-11-22T08:00:00Z') };
    const q = query(outlookCalendarUrl(twoDays, { url: PAGE }));
    assert.equal(q.allday, 'true');
    assert.equal(q.startdt, '2026-11-20');
    assert.equal(q.enddt, '2026-11-22');
    assert.equal('allday' in query(outlookCalendarUrl(timed, { url: PAGE })), false);
  });

  test('escapes the same way', () => {
    const url = outlookCalendarUrl({ ...timed, title: 'Q&A #2 + more', description: 'a\nb' }, { url: PAGE });
    assert.match(url, /subject=Q%26A%20%232%20%2B%20more&/);
    assert.equal(query(url).body, `a\nb\n\nEvent page: ${PAGE}`);
  });
});

describe('same data as the .ics file', () => {
  const unfold = (ics) => ics.replace(/\r\n /g, '').split('\r\n');
  /** A property of the VEVENT (the VTIMEZONE block has DTSTART lines too). */
  const prop = (ics, name) => {
    const lines = unfold(ics);
    return lines.slice(lines.indexOf('BEGIN:VEVENT')).find((l) => l.startsWith(`${name}:`) || l.startsWith(`${name};`));
  };
  const now = new Date('2026-11-10T00:00:00Z');

  test('title, location and description match (the file keeps the full description)', () => {
    const f = calendarFields(timed, { url: PAGE });
    const ics = eventToIcs(timed, { url: PAGE, now });
    assert.equal(prop(ics, 'SUMMARY'), `SUMMARY:${f.title}`);
    assert.equal(prop(ics, 'LOCATION'), 'LOCATION:Knight Management Center\\, room 102');
    assert.equal(prop(ics, 'DESCRIPTION'), `DESCRIPTION:Group review before the midterm.\\n\\nEvent page: ${PAGE}`);
  });

  test('all-day events are dates in the file too', () => {
    const twoDays = { ...timed, startsAt: new Date('2026-11-20T08:00:00Z'), endsAt: new Date('2026-11-22T08:00:00Z') };
    const ics = eventToIcs(twoDays, { url: PAGE, now });
    assert.equal(prop(ics, 'DTSTART'), 'DTSTART;VALUE=DATE:20261120');
    assert.equal(prop(ics, 'DTEND'), 'DTEND;VALUE=DATE:20261122');
  });
});
