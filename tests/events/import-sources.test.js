// Parsing the two imported sources from saved responses (fixtures/import/):
// the GSB filter, Pacific times, excerpts, and the GSB website's dedupe.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  fetchStanfordEvents, instanceTimes, isAtKnightCenter, isGsbDepartment, locationName, mapLocalistEvents,
} from '../../lib/events/import/stanford-events.js';
import {
  externalIdFor, fetchGsbSite, LISTING_URL, parseEventPage, parseGsbDate, parseGsbTime, parseListing, rowToEvent,
  toInstants,
} from '../../lib/events/import/gsb-site.js';
import { linkOnHost } from '../../lib/events/import/shared.js';
import { checkStanfordLive } from '../../lib/events/import/stanford-live.js';
import { PoliteClient } from '../../lib/events/import/http.js';
import { formatEventWhen } from '../../lib/events/format.js';
import { normalizeTitle } from '../../lib/events/import/text.js';

import { fixture, fixtureClient, GSB_ROUTES, json, LOCALIST_ROUTES, NOW } from './import-fixtures.js';

const when = (e) => formatEventWhen(e.startsAt, e.endsAt);

describe('events.stanford.edu: which events are GSB events', () => {
  const departments = json('localist-departments.json').departments.map((d) => d.department);

  test('GSB departments by name, by gsb.stanford.edu website, or by the extra list', () => {
    const gsb = departments.filter(isGsbDepartment).map((d) => d.name.trim()).sort();
    assert.deepEqual(gsb, [
      'Center for Entrepreneurial Studies, GSB',
      'Center for Social Innovation',
      'Corporations and Society Initiative (CASI)',
      'GSB View From The Top',
      'Graduate School of Business -  Library',
    ]);
    // Not GSB despite "Knight" or "Business" nearby.
    assert.equal(isGsbDepartment({ name: 'Knight-Hennessy Scholars', url: 'https://knight-hennessy.stanford.edu' }), false);
    assert.equal(isGsbDepartment({ name: 'Knight Initiative for Brain Resilience', url: '' }), false);
  });

  test('Knight Management Center locations, but not the other Gunn buildings', () => {
    const at = (location_name, address = '') => isAtKnightCenter({ location_name, address });
    assert.equal(at('GSB Knight - Arbuckle / Cemex', '641 Knight Way, Stanford, CA 94305'), true);
    assert.equal(at('Knight Management Center, Zambrano Hall'), true);
    assert.equal(at('Graduate School of Business', '655 Knight Way Stanford, CA 94305 USA'), true);
    assert.equal(at('Gunn Building (SIEPR)', '366 Galvez Street, Stanford, CA 94305'), false);
    assert.equal(at('Stanford Neurosciences Building | Gunn Rotunda (E241)'), false);
    assert.equal(at('Knight-Hennessy Scholars, Denning House'), false);
  });

  test('the fixture: keeps the 3 real GSB events and the GSB synthetic ones, skips private and rejected', async () => {
    const client = fixtureClient(LOCALIST_ROUTES);
    const result = await fetchStanfordEvents(client, { now: NOW });
    assert.equal(result.seen, 10);
    assert.deepEqual(result.skipped, { private: 1, rejected: 1, notGsb: 3, badLink: 0 });
    assert.deepEqual(
      result.events.map((e) => [e.title, e.category, e.status]),
      [
        ['A Conversation with Kanishka Narayan, MBA ’21, U.K. Minister for AI', 'academic', 'scheduled'],
        ['An Extreme Event: 🌿 Community-Led Social Innovation in Times of Crisis in Nepal', 'academic', 'scheduled'],
        ['International Students & Entrepreneurship: Best Practices for Evaluating your Venture', 'career', 'scheduled'],
        ['Synthetic: Library research drop-in hours', 'academic', 'scheduled'],
        ['Synthetic: Library research drop-in hours', 'academic', 'scheduled'],
        ['Synthetic: View From The Top with a guest CEO', 'academic', 'cancelled'],
      ],
    );
    // Both pages read; nothing else.
    assert.deepEqual(client.asked, Object.keys(LOCALIST_ROUTES));
  });

  test('one GSB OS event per occurrence, keyed by the instance id', async () => {
    const { events } = await fetchStanfordEvents(fixtureClient(LOCALIST_ROUTES), { now: NOW });
    const library = events.filter((e) => e.title.includes('Library'));
    assert.deepEqual(library.map((e) => e.externalId), ['900103', '900104']);
    assert.equal(library[0].externalUrl, 'https://events.stanford.edu/event/synthetic-900003');
  });

  test('locations: the place name and room, without the street address', async () => {
    const { events } = await fetchStanfordEvents(fixtureClient(LOCALIST_ROUTES), { now: NOW });
    assert.deepEqual(events.slice(0, 4).map((e) => e.location), [
      'GSB Knight - Arbuckle / Cemex',
      'Stanford Graduate School of Business, McClelland - M101D (Co-Lab)',
      'Graduate School of Business, G102 (Gunn Building, first floor)',
      'Graduate School of Business - Library, Bass 101',
    ]);
    assert.equal(locationName('Stanford GSB, 655 Knight Way, Stanford'), 'Stanford GSB');
  });

  test('descriptions: plain text, at most 400 characters, no phone numbers or emails', async () => {
    const { events } = await fetchStanfordEvents(fixtureClient(LOCALIST_ROUTES), { now: NOW });
    for (const e of events) {
      if (e.description === null) continue;
      assert.ok(e.description.length <= 400, `${e.title}: ${e.description.length}`);
      assert.doesNotMatch(e.description, /<|>|\d{3}-\d{3}-\d{4}|\S+@\S+\.[a-z]{2,}/); // "AI@GSB" is fine
    }
    assert.equal(
      events.find((e) => e.title.includes('Library')).description,
      'Bring your research questions. Call or email to book a slot.',
    );
  });
});

describe('Pacific times', () => {
  test('Localist offsets are read as given (PST in November)', () => {
    const t = instanceTimes({ start: '2026-11-17T18:00:00-08:00', end: '2026-11-17T18:45:00-08:00', all_day: false });
    assert.equal(t.startsAt.toISOString(), '2026-11-18T02:00:00.000Z');
    assert.equal(formatEventWhen(t.startsAt, t.endsAt), 'Tue, Nov 17 · 6:00–6:45 pm');
  });

  test('Localist: all day is midnight to midnight Pacific; no end means one hour', () => {
    const allDay = instanceTimes({ start: '2026-11-19T00:00:00-08:00', end: null, all_day: true });
    assert.equal(allDay.startsAt.toISOString(), '2026-11-19T08:00:00.000Z');
    assert.equal(allDay.endsAt.toISOString(), '2026-11-20T08:00:00.000Z');
    assert.equal(when(allDay), 'Thu, Nov 19 · All day');
    const noEnd = instanceTimes({ start: '2026-11-18T12:00:00-08:00', end: null, all_day: false });
    assert.equal(noEnd.endsAt.getTime() - noEnd.startsAt.getTime(), 60 * 60 * 1000);
  });

  test('GSB website wall-clock times become the right instant across daylight saving', () => {
    const t = (date, time) => toInstants({ firstDay: date, lastDay: date, time: parseGsbTime(time) });
    // PST (November) and PDT (April): the same 12:00 pm is 20:00 and 19:00 UTC.
    assert.equal(t({ year: 2026, month: 11, day: 17 }, '12:00pm – 1:00pm').startsAt.toISOString(), '2026-11-17T20:00:00.000Z');
    assert.equal(t({ year: 2027, month: 4, day: 1 }, '12:00pm – 1:00pm').startsAt.toISOString(), '2027-04-01T19:00:00.000Z');
    // The day clocks spring forward (Mar 14, 2027): 9:00 am is PDT.
    assert.equal(t({ year: 2027, month: 3, day: 14 }, '9:00am').startsAt.toISOString(), '2027-03-14T16:00:00.000Z');
    // Ends after midnight.
    const late = t({ year: 2026, month: 11, day: 20 }, '10:00pm – 1:00am');
    assert.equal(when(late), 'Fri, Nov 20 · 10:00 pm–Sat, Nov 21 · 1:00 am');
    // Another zone on the page: Eastern.
    const eastern = toInstants(
      { firstDay: { year: 2027, month: 1, day: 15 }, lastDay: { year: 2027, month: 1, day: 15 }, time: parseGsbTime('9:00am') },
      'EST',
    );
    assert.equal(eastern.startsAt.toISOString(), '2027-01-15T14:00:00.000Z');
  });

  test('GSB website dates and times', () => {
    assert.deepEqual(parseGsbDate('Tuesday, Nov 17, 2026'), { year: 2026, month: 11, day: 17 });
    assert.deepEqual(parseGsbDate('Tuesday, December 01, 2026'), { year: 2026, month: 12, day: 1 });
    assert.deepEqual(parseGsbDate('Feb 27', 2027), { year: 2027, month: 2, day: 27 });
    assert.equal(parseGsbDate('Feb 30, 2027'), null);
    assert.deepEqual(parseGsbTime('6:00pm – 6:45pm'), { start: [18, 0], end: [18, 45] });
    assert.equal(parseGsbTime('All Day'), null);
    assert.equal(parseGsbTime('12:00am – 11:59pm'), null); // the site's way of saying all day
  });
});

describe('www.gsb.stanford.edu/events', () => {
  test('the listing: every row, with links, academic calendar rows and the next-page link', () => {
    const { rows, hasMore } = parseListing(fixture('gsb-listing.html'));
    assert.equal(hasMore, true);
    assert.deepEqual(
      rows.map((r) => [externalIdFor(r), when(rowToEvent(r))]),
      [
        ['/events/conversation-cyril-ramaphosa-president-south-africa', 'Tue, Nov 17 · 12:00–1:00 pm'],
        ['/events/conversation-kanishka-narayan-mba-21-uk-minister-ai', 'Tue, Nov 17 · 6:00–6:45 pm'],
        ['/events/2026-california-econometrics-conference-honor-guido-imbens', 'Fri, Nov 20–Sat, Nov 21'],
        ['calendar:2026-11-23:thanksgiving-recess-no-classes', 'Mon, Nov 23–Fri, Nov 27'],
        ['https://groups.stanford.edu/topics/12515/events/304123', 'Tue, Dec 1 · 9:00–10:00 am'],
        ['/events/stanford-forum-ai-tax-policy', 'Fri, Dec 4 · All day'],
        ['calendar:2026-12-04:last-day-of-gsb-and-university-classes', 'Fri, Dec 4 · All day'],
        ['calendar:2026-12-07:exams', 'Mon, Dec 7–Fri, Dec 11'],
        ['https://groups.stanford.edu/events/294416', 'Tue, Dec 8 · 9:00–10:00 am'],
        ['calendar:2026-12-14:winter-recess-no-classes', 'Mon, Dec 14–Fri, Jan 1'],
        ['calendar:2027-01-04:first-day-of-gsb-and-university-classes', 'Mon, Jan 4 · All day'],
        ['/events/stanford-global-economic-forum', 'Fri, Jan 15–Sun, Jan 17'],
      ],
    );
    const online = rowToEvent(rows[4]);
    assert.equal(online.location, 'Online');
    // Its row links to groups.stanford.edu, which we don't link to: the event links to the GSB listing.
    assert.equal(online.externalUrl, 'https://www.gsb.stanford.edu/events');
    assert.equal(rowToEvent(rows[3]).externalUrl, 'https://www.gsb.stanford.edu/events');
    assert.equal(
      rowToEvent(rows[0]).externalUrl,
      'https://www.gsb.stanford.edu/events/conversation-cyril-ramaphosa-president-south-africa',
    );
  });

  test('an event page with a date range in its date field', () => {
    const page = parseEventPage(fixture('gsb-event-econometrics.html'));
    assert.deepEqual(page.when, {
      firstDay: { year: 2026, month: 11, day: 20 }, lastDay: { year: 2026, month: 11, day: 21 }, time: null,
    });
    assert.equal(page.venue, 'Stanford Graduate School of Business');
  });

  test('an event page adds the venue, the time zone and the summary', () => {
    const page = parseEventPage(fixture('gsb-event-ramaphosa.html'));
    assert.equal(page.title, 'A Conversation with Cyril Ramaphosa, President of South Africa');
    assert.equal(page.zone, 'PST');
    assert.equal(page.venue, 'CEMEX Auditorium');
    assert.match(page.summary, /^Stanford Leadership Institute invites you/);
    const row = parseListing(fixture('gsb-listing.html')).rows[0];
    const e = rowToEvent(row, page);
    assert.equal(e.startsAt.toISOString(), '2026-11-17T20:00:00.000Z');
    assert.equal(e.location, 'CEMEX Auditorium');
  });

  test('reads only the window, skips events already on events.stanford.edu, and never follows other sites', async () => {
    const client = fixtureClient(GSB_ROUTES);
    const fromLocalist = new Set([
      `${normalizeTitle('A Conversation with Kanishka Narayan, MBA ’21, U.K. Minister for AI')}|${Date.parse('2026-11-18T02:00:00Z')}`,
    ]);
    const result = await fetchGsbSite(client, {
      now: NOW,
      skip: async (title, startsAt) => fromLocalist.has(`${normalizeTitle(title)}|${startsAt.getTime()}`),
    });
    assert.equal(result.duplicates, 1);
    // The two rows that link to groups.stanford.edu.
    assert.equal(result.linksReplaced, 2);
    assert.deepEqual(
      result.events.map((e) => [e.title, when(e), e.category]),
      [
        ['A Conversation with Cyril Ramaphosa, President of South Africa', 'Tue, Nov 17 · 12:00–1:00 pm', 'academic'],
        ['2026 California Econometrics Conference in Honor of Guido Imbens', 'Fri, Nov 20–Sat, Nov 21', 'academic'],
        ['Thanksgiving Recess | No Classes', 'Mon, Nov 23–Fri, Nov 27', 'academic'],
        ['Designing A Meaningful Life for Mid-Career & Senior Professionals', 'Tue, Dec 1 · 9:00–10:00 am', 'career'],
        ['Stanford Forum on AI & Tax Policy', 'Fri, Dec 4 · All day', 'academic'],
        ['Last Day of GSB and University Classes', 'Fri, Dec 4 · All day', 'academic'],
        ['Exams', 'Mon, Dec 7–Fri, Dec 11', 'academic'],
        ['“Ctrl+Alt+Doubt: Decoding Conspiracy Talk,” Professor Huggy Rao', 'Tue, Dec 8 · 9:00–10:00 am', 'academic'],
      ],
    );
    // The listing once (page 1 already reaches past the window), then only
    // the GSB event pages in the window that weren't duplicates.
    assert.deepEqual(client.asked, [
      'https://www.gsb.stanford.edu/events',
      'https://www.gsb.stanford.edu/events/conversation-cyril-ramaphosa-president-south-africa',
      'https://www.gsb.stanford.edu/events/2026-california-econometrics-conference-honor-guido-imbens',
      'https://www.gsb.stanford.edu/events/stanford-forum-ai-tax-policy',
    ]);
    const econ = result.events[1];
    assert.equal(econ.location, 'Stanford Graduate School of Business'); // not "655 Knight Way"
    assert.match(econ.description, /^Guido Imbens has deeply shaped the field of economics/);
    const tax = result.events[4];
    assert.equal(tax.location, 'Paul Brest Hall');
    assert.equal(tax.description, 'A forum on how AI changes tax policy. Questions? Call.');
  });
});

describe("imported events' links (issue #57)", () => {
  const LOCALIST = ['events.stanford.edu'];
  const BAD = [
    ['http', 'http://events.stanford.edu/event/x'],
    ['javascript:', 'javascript:alert(document.cookie)'],
    ['data:', 'data:text/html,<p>hi</p>'],
    ['another host', 'https://evil.example.com/event/x'],
    ['a look-alike host', 'https://events.stanford.edu.evil.com/event/x'],
    ['a host ending in the right name', 'https://fakeevents.stanford.edu/event/x'],
    ['a user name before the host', 'https://events.stanford.edu@evil.com/event/x'],
    ['a port', 'https://events.stanford.edu:8443/event/x'],
    ['a relative link', '/event/x'],
    ['a protocol-relative link', '//evil.com/event/x'],
    ['nothing', null],
  ];

  test('linkOnHost keeps only https links on the given hosts', () => {
    assert.equal(linkOnHost('https://events.stanford.edu/event/x', LOCALIST), 'https://events.stanford.edu/event/x');
    assert.equal(linkOnHost('HTTPS://Events.Stanford.edu/event/x', LOCALIST), 'https://events.stanford.edu/event/x');
    for (const [what, url] of BAD) assert.equal(linkOnHost(url, LOCALIST), null, what);
  });

  test('events.stanford.edu: an event whose link is off the site is skipped and counted', async () => {
    const page1 = json('localist-events-page1.json').events.map((r) => r.event);
    const gsbIds = new Set(
      json('localist-departments.json').departments.map((d) => d.department).filter(isGsbDepartment).map((d) => d.id),
    );
    const good = mapLocalistEvents(page1, gsbIds);
    assert.equal(good.skipped.badLink, 0);
    assert.ok(good.events.length > 0);

    const [model] = page1;
    const crafted = BAD.map(([, url], i) => ({ ...model, id: 990000 + i, localist_url: url }));
    const bad = mapLocalistEvents(crafted, gsbIds);
    assert.deepEqual(bad.events, []);
    assert.equal(bad.skipped.badLink, BAD.length);
  });

  test('GSB website: a row linking anywhere but www.gsb.stanford.edu over https links to the listing', () => {
    const { rows } = parseListing(fixture('gsb-listing.html'));
    const row = rows[0];
    const linkFor = (href) => rowToEvent({ ...row, href }).externalUrl;
    assert.equal(linkFor('/events/a-talk'), 'https://www.gsb.stanford.edu/events/a-talk');
    assert.equal(linkFor('https://gsb.stanford.edu/events/a-talk'), 'https://gsb.stanford.edu/events/a-talk');
    for (const href of [
      'http://www.gsb.stanford.edu/events/a-talk',
      'javascript:alert(1)',
      'https://evil.example.com/events/a-talk',
      'https://www.gsb.stanford.edu.evil.com/events/a-talk',
      'https://www.gsb.stanford.edu@evil.com/events/a-talk',
      '//evil.com/events/a-talk',
      'https://groups.stanford.edu/events/1',
    ]) {
      assert.equal(linkFor(href), LISTING_URL, href);
    }
  });
});

describe('live.stanford.edu', () => {
  test('is skipped because its robots.txt disallows us', async () => {
    const fetch = async (url) =>
      url === 'https://live.stanford.edu/robots.txt' ? new Response(fixture('robots-live.txt')) : new Response('', { status: 500 });
    const client = new PoliteClient({ fetch, sleep: async () => {} });
    assert.deepEqual(await checkStanfordLive(client), { allowed: false });
  });
});
