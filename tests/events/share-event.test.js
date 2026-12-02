// "Share an event": reading calendar invites (ics-import.js) and saving what
// students share (share-event.ts, migration 006).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { setup, NOW } from './helpers.js';
import { readInvite } from '../../lib/events/ics-import.js';
import { checkShare, saveShare, shareId, SHARE_LIMITS } from '../../lib/events/share-event.ts';
import { getEventDetail } from '../../lib/events/queries.ts';
import { noticeFor } from '../../lib/events/notices.ts';

const at = { now: NOW }; // Mon, Nov 9, 2026, 12:00 pm Pacific
const ics = (vevents, head = '') =>
  ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Google Inc//Google Calendar 70.9054//EN', head, ...vevents, 'END:VCALENDAR']
    .filter(Boolean).join('\r\n');
const vevent = (lines) => ['BEGIN:VEVENT', ...lines, 'END:VEVENT'].join('\r\n');

describe('reading an invite', () => {
  test('a Google invitation in Pacific time, with folded lines, escapes and Google boilerplate', () => {
    const r = readInvite(ics([vevent([
      'DTSTART;TZID=America/Los_Angeles:20261202T183000',
      'DTEND;TZID=America/Los_Angeles:20261202T200000',
      'SUMMARY:Board game night\\, EV',
      'LOCATION:Makers Space\\, EVGR C 158',
      'ORGANIZER;CN="Rufo, Gaming Club":mailto:rufo@stanford.edu',
      'UID:abc123@google.com',
      'DESCRIPTION:Bring friends.\\nFirst-timers welcome.\\n\\n-::~:~::~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~::~:~::-\\nJoin with Google Me',
      ' et: https://meet.google.com/x',
      'BEGIN:VALARM', 'TRIGGER:-PT10M', 'SUMMARY:alarm, ignore me', 'END:VALARM',
    ])], 'METHOD:REQUEST'), at);
    assert.equal(r.ok, true);
    assert.equal(r.title, 'Board game night, EV');
    assert.equal(r.location, 'Makers Space, EVGR C 158');
    assert.equal(r.organizer, 'Rufo, Gaming Club');
    assert.equal(r.description, 'Bring friends.\nFirst-timers welcome.');
    assert.equal(r.uid, 'abc123@google.com');
    assert.equal(r.cancelled, false);
    assert.deepEqual(r.occurrences, [{ startsAt: new Date('2026-12-03T02:30:00Z'), endsAt: new Date('2026-12-03T04:00:00Z') }]);
  });

  test('UTC times, all-day dates, and a duration instead of an end', () => {
    const utc = readInvite(ics([vevent(['DTSTART:20261210T200000Z', 'DURATION:PT1H30M', 'SUMMARY:Talk'])]), at);
    assert.deepEqual(utc.occurrences[0], { startsAt: new Date('2026-12-10T20:00:00Z'), endsAt: new Date('2026-12-10T21:30:00Z') });
    const allDay = readInvite(ics([vevent(['DTSTART;VALUE=DATE:20270129', 'DTEND;VALUE=DATE:20270201', 'SUMMARY:Skiebel'])]), at);
    assert.deepEqual(allDay.occurrences[0], { startsAt: new Date('2027-01-29T08:00:00Z'), endsAt: new Date('2027-02-01T08:00:00Z') });
  });

  test('a weekly invite becomes one date per week, with skipped and moved weeks, across daylight saving', () => {
    const r = readInvite(ics([
      vevent([
        'DTSTART;TZID=America/Los_Angeles:20270303T203000', 'DTEND;TZID=America/Los_Angeles:20270303T220000',
        'RRULE:FREQ=WEEKLY;UNTIL=20270326T000000Z', 'EXDATE;TZID=America/Los_Angeles:20270310T203000',
        'SUMMARY:TALK', 'UID:talk@google.com',
      ]),
      vevent([
        'RECURRENCE-ID;TZID=America/Los_Angeles:20270317T203000', 'DTSTART;TZID=America/Los_Angeles:20270315T203000',
        'DTEND;TZID=America/Los_Angeles:20270315T220000', 'SUMMARY:TALK', 'UID:talk@google.com',
      ]),
    ]), at);
    // Mar 3 (PST), Mar 10 skipped, Mar 17 moved to Mon Mar 15 (PDT), Mar 24 (PDT).
    assert.deepEqual(r.occurrences.map((o) => o.startsAt.toISOString()), [
      '2027-03-04T04:30:00.000Z', '2027-03-16T03:30:00.000Z', '2027-03-25T03:30:00.000Z',
    ]);
  });

  test('COUNT, cancelled instances, past dates dropped, and at most 15', () => {
    const r = readInvite(ics([
      vevent(['DTSTART:20261102T180000Z', 'DTEND:20261102T190000Z', 'RRULE:FREQ=WEEKLY;COUNT=4', 'SUMMARY:Lunch', 'UID:l']),
      vevent(['RECURRENCE-ID:20261116T180000Z', 'DTSTART:20261116T180000Z', 'DTEND:20261116T190000Z', 'STATUS:CANCELLED', 'UID:l']),
    ]), at);
    assert.deepEqual(r.occurrences.map((o) => o.startsAt.toISOString().slice(0, 10)), ['2026-11-23']);
    const many = readInvite(ics([vevent(['DTSTART:20261110T180000Z', 'DTEND:20261110T190000Z', 'RRULE:FREQ=DAILY', 'SUMMARY:Daily'])]), at);
    assert.equal(many.occurrences.length, 15);
    assert.equal(many.warnings.length, 1);
  });

  test('refuses what it can’t read, with a message', () => {
    const cases = [
      ['not an invite', 'hello'],
      ['no event', ics([])],
      ['another time zone', ics([vevent(['DTSTART;TZID=Europe/Paris:20261210T200000', 'SUMMARY:x'])])],
      ['no start', ics([vevent(['SUMMARY:x'])])],
      ['bad dates', ics([vevent(['DTSTART:2026-12-10', 'SUMMARY:x'])])],
      ['ends before it starts', ics([vevent(['DTSTART:20261210T200000Z', 'DTEND:20261210T190000Z', 'SUMMARY:x'])])],
      ['already over', ics([vevent(['DTSTART:20261001T200000Z', 'DTEND:20261001T210000Z', 'SUMMARY:x'])])],
    ];
    for (const [what, text] of cases) {
      const r = readInvite(text, at);
      assert.equal(r.ok, false, what);
      assert.ok(r.error.length > 10, what);
    }
  });

  test('a cancellation is marked, and an odd repeat keeps only the first date', () => {
    assert.equal(readInvite(ics([vevent(['DTSTART:20261210T200000Z', 'SUMMARY:x', 'STATUS:CANCELLED'])], 'METHOD:CANCEL'), at).cancelled, true);
    const odd = readInvite(ics([vevent(['DTSTART:20261210T200000Z', 'RRULE:FREQ=MONTHLY;BYDAY=2TH', 'SUMMARY:x'])]), at);
    assert.equal(odd.occurrences.length, 1);
    assert.equal(odd.warnings.length, 1);
  });
});

const form = (o = {}) => ({
  source: 'blast', title: 'Board game night', category: 'social', postedBy: 'Gaming Club',
  startsAt: '2026-12-02T18:30', endsAt: '2026-12-02T20:00', location: 'EVGR C 158', url: 'https://partiful.com/e/x',
  description: 'Games.', occurrences: '', uid: '', ...o,
});

describe('checking the form', () => {
  test('a good form, typed in', () => {
    const r = checkShare(form(), at);
    assert.equal(r.ok, true);
    assert.deepEqual(r.value.occurrences, [{ startsAt: new Date('2026-12-03T02:30:00Z'), endsAt: new Date('2026-12-03T04:00:00Z') }]);
  });

  const bad = {
    source: { source: 'gsb_os' }, title: { title: 'Hi' }, category: { category: 'x' }, postedBy: { postedBy: ' ' },
    url: { url: 'http://x.com' }, startsAt: { startsAt: '' }, endsAt: { endsAt: '2026-12-02T18:00' },
    location: { location: 'x'.repeat(201) }, description: { description: 'x'.repeat(1001) },
  };
  for (const [field, o] of Object.entries(bad)) {
    test(`flags ${field}`, () => {
      const r = checkShare(form(o), at);
      assert.equal(r.ok, false);
      assert.ok(r.errors[field], JSON.stringify(r.errors));
    });
  }

  test('CareerHub needs a link; past events and over-long events are refused', () => {
    assert.ok(checkShare(form({ source: 'careerhub', url: '' }), at).errors.url);
    assert.ok(checkShare(form({ startsAt: '2026-11-01T10:00', endsAt: '2026-11-01T11:00' }), at).errors.endsAt);
    assert.ok(checkShare(form({ endsAt: '2026-12-30T20:00' }), at).errors.endsAt);
  });

  test('dates from an invite: past ones dropped, broken or too many refused', () => {
    const occ = (list) => form({ occurrences: JSON.stringify(list), startsAt: '', endsAt: '' });
    const ok = checkShare(occ([
      { startsAt: '2026-11-02T18:00:00Z', endsAt: '2026-11-02T19:00:00Z' },
      { startsAt: '2026-11-16T18:00:00Z', endsAt: '2026-11-16T19:00:00Z' },
    ]), at);
    assert.equal(ok.value.occurrences.length, 1);
    assert.ok(checkShare(occ([{ startsAt: 'x', endsAt: 'y' }]), at).errors.startsAt);
    assert.ok(checkShare(form({ occurrences: 'not json' }), at).errors.startsAt);
    const sixteen = Array.from({ length: SHARE_LIMITS.occurrences + 1 }, (_, i) => ({
      startsAt: new Date(Date.UTC(2026, 11, 1 + i, 18)).toISOString(), endsAt: new Date(Date.UTC(2026, 11, 1 + i, 19)).toISOString(),
    }));
    assert.ok(checkShare(occ(sixteen), at).errors.startsAt);
  });
});

describe('somewhere else', () => {
  test('"other" is a source you can share from, with or without a link', async () => {
    assert.equal(checkShare(form({ source: 'other', url: '' }), at).ok, true);
    const ctx = await setup();
    const r = await saveShare(ctx.db, ctx.as('student'), checkShare(form({ source: 'other' }), at).value, at);
    const detail = await getEventDetail(ctx.db, r.created[0], ctx.as('s2'), at);
    assert.equal(detail.source, 'other');
    assert.equal(detail.postedBy, 'Gaming Club');
  });
});

describe('saving', () => {
  const ready = (o = {}) => checkShare(form(o), at).value;

  test('saves with who posted it and who shared it, shown on the event page', async () => {
    const ctx = await setup();
    const r = await saveShare(ctx.db, ctx.as('student'), ready(), at);
    assert.equal(r.ok, true);
    assert.equal(r.created.length, 1);
    const detail = await getEventDetail(ctx.db, r.created[0], ctx.as('s2'), at);
    assert.equal(detail.postedBy, 'Gaming Club');
    assert.equal(detail.source, 'blast');
    assert.ok(detail.sharedByName);
    assert.equal(detail.canManage, false);
  });

  test('sharing the same event again changes nothing, even from someone else', async () => {
    const ctx = await setup();
    const first = await saveShare(ctx.db, ctx.as('student'), ready(), at);
    const again = await saveShare(ctx.db, ctx.as('s2'), ready({ title: 'board game night', location: 'Somewhere else' }), at);
    assert.deepEqual(again, { ok: true, created: [], skipped: first.created });
    const [{ location }] = await ctx.db.query('select location from events where id = $1', [first.created[0]]);
    assert.equal(location, 'EVGR C 158');
  });

  test('the same invite is recognized by its UID, whatever the title', () => {
    const a = shareId({ uid: 'x@google.com', title: 'A' }, new Date('2026-12-03T02:30:00Z'));
    assert.equal(a, shareId({ uid: 'x@google.com', title: 'B' }, new Date('2026-12-03T02:30:00Z')));
    assert.notEqual(a, shareId({ uid: 'x@google.com', title: 'A' }, new Date('2026-12-10T02:30:00Z')));
  });

  test('a repeating invite saves one event per date', async () => {
    const ctx = await setup();
    const list = [0, 7, 14].map((d) => ({
      startsAt: new Date(Date.UTC(2026, 11, 2 + d, 4, 30)).toISOString(), endsAt: new Date(Date.UTC(2026, 11, 2 + d, 6)).toISOString(),
    }));
    const r = await saveShare(ctx.db, ctx.as('student'), ready({ occurrences: JSON.stringify(list), uid: 'talk@google.com' }), at);
    assert.equal(r.created.length, 3);
  });

  test(`at most ${SHARE_LIMITS.perDay} a day per student`, async () => {
    const ctx = await setup();
    for (let i = 0; i < SHARE_LIMITS.perDay; i++) {
      assert.equal((await saveShare(ctx.db, ctx.as('student'), ready({ title: `Event number ${i}` }), at)).ok, true);
    }
    const over = await saveShare(ctx.db, ctx.as('student'), ready({ title: 'One too many' }), at);
    assert.equal(over.ok, false);
    assert.equal(over.reason, 'limit');
    assert.equal((await saveShare(ctx.db, ctx.as('s2'), ready({ title: 'Someone else' }), at)).ok, true);
    const later = { now: new Date(NOW.getTime() + 25 * 60 * 60 * 1000) };
    assert.equal((await saveShare(ctx.db, ctx.as('student'), checkShare(form({ title: 'Next day' }), later).value, later)).ok, true);
  });

  test('deleting the sharer keeps the event; only shared events can have a sharer', async () => {
    const ctx = await setup();
    const r = await saveShare(ctx.db, ctx.as('s2'), ready(), at);
    await ctx.db.query('delete from users where id = $1', [ctx.ids.s2]);
    const [row] = await ctx.db.query('select shared_by from events where id = $1', [r.created[0]]);
    assert.equal(row.shared_by, null);
    await assert.rejects(ctx.db.query(
      "update events set shared_by = $1 where source = 'gsb_os'", [ctx.ids.student],
    ).then(async () => { const [{ n }] = await ctx.db.query("select count(*)::int as n from events where source = 'gsb_os'"); if (n === 0) throw new Error('no rows'); }));
  });

  test('the notices after sharing', () => {
    assert.equal(noticeFor('shared', { waitlistPosition: null }).variant, 'success');
    assert.equal(noticeFor('already_shared', { waitlistPosition: null }).variant, 'info');
  });
});

describe('sign-up deadline (user test, Dec 2)', () => {
  test('optional; read in Pacific time; must be a date before the event ends', () => {
    assert.equal(checkShare(form(), at).value.signupDeadline, null);
    assert.deepEqual(checkShare(form({ signupDeadline: '2026-11-30T17:00' }), at).value.signupDeadline, new Date('2026-12-01T01:00:00Z'));
    assert.ok(checkShare(form({ signupDeadline: 'soon' }), at).errors.signupDeadline);
    assert.ok(checkShare(form({ signupDeadline: '2026-12-02T20:00' }), at).errors.signupDeadline);
  });

  test('saved and shown on the event page and in the list', async () => {
    const ctx = await setup();
    const r = await saveShare(ctx.db, ctx.as('student'), checkShare(form({ signupDeadline: '2026-11-30T17:00' }), at).value, at);
    const detail = await getEventDetail(ctx.db, r.created[0], ctx.as('s2'), at);
    assert.deepEqual(detail.signupDeadline, new Date('2026-12-01T01:00:00Z'));
    const [row] = await ctx.db.query('select signup_deadline from events where id = $1', [r.created[0]]);
    assert.deepEqual(new Date(row.signup_deadline), new Date('2026-12-01T01:00:00Z'));
  });
});
