// Issue #58: /events is paged with a keyset on (starts_at, id), 50 a page,
// and calendar queries never cover more than the calendar's longest view.
// Against a real Postgres in memory (PGlite).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { setup, makeEvent, NOW, HOUR } from './helpers.js';
import {
  encodeCursor, EVENTS_PER_PAGE, listEventsInRange, listUpcomingEvents, listUpcomingEventsPage,
  MAX_CALENDAR_RANGE_MS, parseCursor,
} from '../../lib/events/queries.ts';

const DAY = 24 * HOUR;
const titles = (events) => events.map((e) => e.title);

/** `n` events, one an hour from tomorrow, titled "Event 1", "Event 2", ... */
async function addEvents(ctx, n, { from = NOW.getTime() + DAY, category } = {}) {
  for (let i = 1; i <= n; i++) {
    await makeEvent(ctx, { title: `Event ${i}`, startsAt: new Date(from + i * HOUR), category });
  }
}

/** Every page in order, following `next` until it's null. */
async function allPages(db, options) {
  const pages = [];
  let after = null;
  do {
    const page = await listUpcomingEventsPage(db, { now: NOW, ...options, after });
    pages.push(page);
    after = page.next;
  } while (after && pages.length < 20);
  return pages;
}

describe('/events pages', () => {
  test('50 a page, as in COST-CONTROLS.md', () => {
    assert.equal(EVENTS_PER_PAGE, 50);
  });

  test('exactly 50 events: one page and no "Show more events"', async () => {
    const ctx = await setup();
    await addEvents(ctx, 50);
    const page = await listUpcomingEventsPage(ctx.db, { now: NOW });
    assert.equal(page.events.length, 50);
    assert.equal(page.next, null);
    await ctx.db.close();
  });

  test('51 events: 50, then the last one, then no more', async () => {
    const ctx = await setup();
    await addEvents(ctx, 51);
    const first = await listUpcomingEventsPage(ctx.db, { now: NOW });
    assert.equal(first.events.length, 50);
    assert.equal(first.events.at(-1).title, 'Event 50');
    assert.deepEqual(first.next, { startsAt: first.events.at(-1).startsAt, id: first.events.at(-1).id });
    const second = await listUpcomingEventsPage(ctx.db, { now: NOW, after: first.next });
    assert.deepEqual(titles(second.events), ['Event 51']);
    assert.equal(second.next, null);
    // listUpcomingEvents is the first page only.
    assert.equal((await listUpcomingEvents(ctx.db, { now: NOW })).length, 50);
    await ctx.db.close();
  });

  test('events at the same time across a page boundary are each shown once, in id order', async () => {
    const ctx = await setup();
    const same = new Date(NOW.getTime() + 2 * DAY);
    // Events 1-3 earlier, then 5 at the same time, so the boundary of a
    // 5-event page falls between them.
    for (let i = 1; i <= 3; i++) await makeEvent(ctx, { title: `Early ${i}`, startsAt: new Date(NOW.getTime() + DAY + i * HOUR) });
    for (let i = 1; i <= 5; i++) await makeEvent(ctx, { title: `Tie ${i}`, startsAt: same });
    await makeEvent(ctx, { title: 'Late', startsAt: new Date(same.getTime() + HOUR) });

    const pages = await allPages(ctx.db, { limit: 5 });
    assert.deepEqual(pages.map((p) => titles(p.events)), [
      ['Early 1', 'Early 2', 'Early 3', 'Tie 1', 'Tie 2'],
      ['Tie 3', 'Tie 4', 'Tie 5', 'Late'],
    ]);
    assert.equal(pages.at(-1).next, null);
    await ctx.db.close();
  });

  test('every page together is the whole list, with no gaps or repeats', async () => {
    const ctx = await setup();
    await addEvents(ctx, 23);
    const whole = await listUpcomingEventsPage(ctx.db, { now: NOW, limit: 100 });
    const pages = await allPages(ctx.db, { limit: 7 });
    assert.deepEqual(pages.map((p) => p.events.length), [7, 7, 7, 2]);
    assert.deepEqual(pages.flatMap((p) => p.events.map((e) => e.id)), whole.events.map((e) => e.id));
    await ctx.db.close();
  });

  test('filters apply on every page', async () => {
    const ctx = await setup();
    await addEvents(ctx, 4, { category: 'sports' });
    await addEvents(ctx, 4, { category: 'social', from: NOW.getTime() + DAY + 30 * 60 * 1000 });
    const pages = await allPages(ctx.db, { category: 'sports', limit: 3 });
    assert.deepEqual(pages.map((p) => p.events.map((e) => e.category)), [['sports', 'sports', 'sports'], ['sports']]);
    await ctx.db.close();
  });

  test('ended events stay out; an empty page after the last event has no next', async () => {
    const ctx = await setup();
    await makeEvent(ctx, { title: 'Over', startsAt: new Date(NOW.getTime() - 5 * HOUR) });
    await makeEvent(ctx, { title: 'Soon', startsAt: new Date(NOW.getTime() + HOUR) });
    const first = await listUpcomingEventsPage(ctx.db, { now: NOW, limit: 1 });
    assert.deepEqual(titles(first.events), ['Soon']);
    assert.equal(first.next, null);
    const past = { startsAt: first.events[0].startsAt, id: first.events[0].id };
    assert.deepEqual(await listUpcomingEventsPage(ctx.db, { now: NOW, after: past }), { events: [], next: null });
    await ctx.db.close();
  });

  test('counts on a page are the right ones for each event', async () => {
    const ctx = await setup();
    await addEvents(ctx, 3);
    const [, second] = (await listUpcomingEventsPage(ctx.db, { now: NOW })).events;
    await ctx.db.query("insert into event_signups (event_id, user_id, status) values ($1, $2, 'going'), ($1, $3, 'waitlist')", [
      second.id, ctx.ids.student, ctx.ids.s2,
    ]);
    const page = await listUpcomingEventsPage(ctx.db, { now: NOW, after: { startsAt: second.startsAt, id: second.id - 1 } });
    assert.deepEqual(page.events.map((e) => [e.title, e.going, e.waitlist]), [['Event 2', 1, 1], ['Event 3', 0, 0]]);
    await ctx.db.close();
  });
});

describe('the cursor in the URL', () => {
  test('round-trips', () => {
    const cursor = { startsAt: new Date('2026-11-12T02:00:00Z'), id: 42 };
    assert.equal(encodeCursor(cursor), '1794448800000-42');
    assert.deepEqual(parseCursor(encodeCursor(cursor)), cursor);
  });

  test('anything malformed starts the list at the top', () => {
    for (const bad of [undefined, '', '42', '-42', '1794535200000', '1794535200000-0', '1794535200000-abc', 'x-1',
      '1794535200000-99999999999', '1794535200000-1; drop table events', ['1794535200000-42']]) {
      assert.equal(parseCursor(bad), null, String(bad));
    }
  });
});

describe('calendar queries stay within the visible window', () => {
  test('a range longer than six weeks is cut to six weeks (plus an hour)', async () => {
    const ctx = await setup();
    const start = new Date(NOW.getTime() + DAY);
    await makeEvent(ctx, { title: 'Inside', startsAt: new Date(start.getTime() + 41 * DAY) });
    await makeEvent(ctx, { title: 'Outside', startsAt: new Date(start.getTime() + 50 * DAY) });
    const events = await listEventsInRange(ctx.db, { start, end: new Date(start.getTime() + 365 * DAY) });
    assert.deepEqual(titles(events), ['Inside']);
    assert.equal(MAX_CALENDAR_RANGE_MS, (42 * 24 + 1) * HOUR);
    await ctx.db.close();
  });
});
