// Reading a downloaded email (.eml) for Share an event: MIME, the sender,
// the subject, the link, and the best-guess date and time.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { readEmail, guessWhen, senderName, cleanSubject, decodeHeader } from '../../lib/events/eml-import.js';
import { readUpload } from '../../lib/events/read-upload.js';

const now = new Date('2026-11-28T20:00:00Z');
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64').replace(/.{76}/g, '$&\r\n');

function email({ subject, from = '"Rufo Monteiro Mauricio via gsb-blast-all" <gsb-blast-all@lists.stanford.edu>', text, html, ics, date = 'Sat, 28 Nov 2026 11:02:00 -0800', listId = '<gsb-blast-mba-2027.lists.stanford.edu>', to = 'gsb-blast-mba-2027@lists.stanford.edu' }) {
  const parts = [];
  if (text) parts.push(['text/plain; charset="UTF-8"', 'quoted-printable', text.replace(/=/g, '=3D').replace(/é/g, '=C3=A9')]);
  if (html) parts.push(['text/html; charset="UTF-8"', 'base64', b64(html)]);
  if (ics) parts.push(['text/calendar; charset="UTF-8"; method=REQUEST; name="invite.ics"', 'base64', b64(ics)]);
  const body = parts.map(([type, enc, content]) => `--BOUNDARY\r\nContent-Type: ${type}\r\nContent-Transfer-Encoding: ${enc}\r\n\r\n${content}\r\n`).join('');
  return [
    'Delivered-To: anovoac@stanford.edu', `Date: ${date}`, `From: ${from}`, `To: ${to}`,
    `List-Id: ${listId}`, `Subject: ${subject}`, 'MIME-Version: 1.0',
    'Content-Type: multipart/alternative;\r\n boundary="BOUNDARY"', '', body + '--BOUNDARY--', '',
  ].join('\r\n');
}

const GAME = `Hey Gamers,\r\n\r\nThe Gaming Club is hosting a board game night at the Makers Space.\r\n\r\nWhen: Wednesday, Dec 2 | 6:30 to 8:00 PM\r\nWhere: Makers Space, EVGR Building C 158\r\nSign up here: https://partiful.com/e/uHjhaKnAQe445P45oLm\r\n\r\nRufo Monteiro\r\nrufo@stanford.edu | (650) 555-0101\r\n_______________\r\nManage Your Blast subscription https://lists.stanford.edu/x`;

describe('reading a blast email', () => {
  test('title, sender, link, location, description and the guessed date and time', () => {
    const r = readEmail(email({ subject: '[blast-27] One More Game Night (Wed 12/2, 6:30PM)', text: GAME }), { now });
    assert.equal(r.ok, true);
    assert.equal(r.source, 'blast');
    assert.equal(r.title, 'One More Game Night (Wed 12/2, 6:30PM)');
    assert.equal(r.postedBy, 'Rufo Monteiro Mauricio');
    assert.equal(r.url, 'https://partiful.com/e/uHjhaKnAQe445P45oLm');
    assert.equal(r.location, 'Makers Space, EVGR Building C 158');
    assert.equal(r.startsAt, '2026-12-02T18:30');
    assert.equal(r.endsAt, '2026-12-02T20:00');
    assert.match(r.description, /board game night/);
    assert.doesNotMatch(r.description, /@|650|Manage Your Blast/);
    assert.equal(r.guessed, true);
    assert.equal(r.warnings.length, 1);
  });

  test('an HTML-only email works too', () => {
    const r = readEmail(email({ subject: '[blast-27] Movie Night', html: '<p>Join us <b>Monday, November 30 at 7 pm</b> in EVGR B 144.</p><p><a href="https://partiful.com/e/02dq">RSVP</a></p>' }), { now });
    assert.equal(r.startsAt, '2026-11-30T19:00');
    assert.equal(r.endsAt, '2026-11-30T20:00');
    assert.equal(r.url, 'https://partiful.com/e/02dq');
  });

  test('an attached invite wins over guessing', () => {
    const ics = ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'DTSTART;TZID=America/Los_Angeles:20270106T203000', 'DTEND;TZID=America/Los_Angeles:20270106T220000',
      'RRULE:FREQ=WEEKLY;COUNT=3', 'SUMMARY:TALK \'28', 'LOCATION:Oberndorf', 'UID:talk@google.com', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    const r = readEmail(email({ subject: "[blast-27] Invitation: TALK '28 @ Weekly", text: 'You are invited.', ics }), { now });
    assert.equal(r.guessed, false);
    assert.equal(r.title, "TALK '28");
    assert.equal(r.occurrences.length, 3);
    assert.equal(r.uid, 'talk@google.com');
    const up = readUpload('talk.eml', email({ subject: 'x', text: 'y', ics }), { now });
    assert.equal(up.dates.length, 3);
    assert.equal(up.values.location, 'Oberndorf');
  });

  test('no time found: the date is mentioned in the warning and the times are left empty', () => {
    const r = readEmail(email({ subject: '[blast] 2027 AI Summit | Save the Date!', text: 'When: Jan 13, 2027, All Day\r\nTickets on Eventbrite: https://www.eventbrite.com/e/x' }), { now });
    assert.equal(r.startsAt, null);
    assert.match(r.warnings[0], /2027-01-13/);
    const up = readUpload('ai.eml', email({ subject: 'x', text: 'When: Jan 13, 2027, All Day' }), { now });
    assert.equal(up.values.startsAt, '');
  });

  test('no date at all', () => {
    const r = readEmail(email({ subject: 'Golf Club update', text: 'Thanks for a great quarter.' }), { now });
    assert.equal(r.startsAt, null);
    assert.match(r.warnings[0], /couldn’t find the date/);
  });

  test('not a blast list: source other', () => {
    const r = readEmail(email({ subject: 'Party', text: 'Fri Dec 4 at 8pm', listId: '<friends.example.com>', from: 'Sam <sam@stanford.edu>', to: 'anovoac@stanford.edu' }), { now });
    assert.equal(r.source, 'other');
    assert.equal(r.postedBy, 'Sam');
  });

  test('refuses files that aren’t emails', () => {
    assert.equal(readEmail('just some text', { now }).ok, false);
    assert.equal('error' in readUpload('x.eml', 'hello world', { now }), true);
  });
});

describe('pieces', () => {
  test('encoded headers, sender names and subjects', () => {
    assert.equal(decodeHeader('=?UTF-8?Q?Caf=C3=A9_night?='), 'Café night');
    assert.equal(decodeHeader('=?utf-8?B?' + Buffer.from('Fiesta 🎉').toString('base64') + '?='), 'Fiesta 🎉');
    assert.equal(senderName('"Blair Ato Anaman Williams via gsb-blast-mba-2027" <gsb-blast-mba-2027@lists.stanford.edu>'), 'Blair Ato Anaman Williams');
    assert.equal(senderName('<noname@stanford.edu>'), '');
    assert.equal(cleanSubject('[blast-27] [blast]-CEE 246P: PropTech Seminar'), 'CEE 246P: PropTech Seminar');
    assert.equal(cleanSubject('Re: [blast-27] Fwd: Skiebel 2027: Last day'), 'Skiebel 2027: Last day');
  });

  const sent = new Date('2026-11-28T19:00:00Z');
  const cases = [
    ['When: Wednesday, Dec 2 | 6:30 to 8:00 PM', '2026-12-02T18:30', '2026-12-02T20:00'],
    ['Tuesday 12/1, 2PM PT', '2026-12-01T14:00', '2026-12-01T15:00'],
    ['Dec 3, 12–1 p.m. at Arbuckle', '2026-12-03T12:00', '2026-12-03T13:00'],
    ['Fri, Nov 13 from 11am - 1pm', '2027-11-13T11:00', '2027-11-13T13:00'],
    ['January 29th, 2027 at noon', '2027-01-29T12:00', '2027-01-29T13:00'],
    ['tonight at 7pm', '2026-11-28T19:00', '2026-11-28T20:00'],
  ];
  for (const [text, start, end] of cases) {
    test(`guesses "${text}"`, () => {
      const g = guessWhen(text, sent);
      assert.equal(g.startsAt, start);
      assert.equal(g.endsAt, end);
    });
  }
});
