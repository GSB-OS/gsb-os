// Limits and pagination on every Events list query (lib/events/queries.ts,
// PAGE_SIZES), against a real Postgres in memory.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { setup, makeEvent, NOW, HOUR } from './helpers.js';
import {
  PAGE_SIZES,
  getMyEvents,
  getUpcomingEvents,
  listEventsInRangeCapped,
  listUpcomingEvents,
  listUpcomingEventsPage,
  parsePageParam,
} from '../../lib/events/queries.ts';
import { signUp } from '../../lib/events/mutations.ts';

/** `n` events, one an hour apart starting tomorrow, titled E1, E2, ... */
async function makeMany(ctx, n, o = {}) {
  const ids = [];
  for (let i = 1; i <= n; i++) {
    ids.push(await makeEvent(ctx, { title: `E${i}`, startsAt: new Date(NOW.getTime() + (24 + i) * HOUR), ...o }));
  }
  return ids;
}
const titles = (events) => events.map((e) => e.title);

describe('page sizes', () => {
  test('every list has a sensible size', () => {
    assert.equal(PAGE_SIZES.list, 24);
    assert.equal(PAGE_SIZES.mine, 24);
    assert.equal(PAGE_SIZES.calendarMonth, 300);
    assert.equal(PAGE_SIZES.calendarWeek, 150);
    assert.equal(PAGE_SIZES.dashboard, 20);
  });

  test('?page= accepts 1 to 100 only', () => {
    assert.equal(parsePageParam('2'), 2);
    assert.equal(parsePageParam('100'), 100);
    for (const bad of [undefined, '', '0', '101', '-1', '1.5', 'abc', '9999', ['2']]) assert.equal(parsePageParam(bad), 1, String(bad));
  });
});

describe('the upcoming list', () => {
  test('pages in start order, and says when there is another page', async () => {
    const ctx = await setup();
    await makeMany(ctx, 5);
    const at = (page) => listUpcomingEventsPage(ctx.db, { now: NOW, page, pageSize: 2 });
    const [p1, p2, p3, p4] = [await at(1), await at(2), await at(3), await at(4)];
    assert.deepEqual([titles(p1.items), p1.hasMore], [['E1', 'E2'], true]);
    assert.deepEqual([titles(p2.items), p2.hasMore], [['E3', 'E4'], true]);
    assert.deepEqual([titles(p3.items), p3.hasMore], [['E5'], false]);
    assert.deepEqual([titles(p4.items), p4.hasMore], [[], false]);
  });

  test('events at the same time keep a stable order across pages', async () => {
    const ctx = await setup();
    const at = new Date(NOW.getTime() + 30 * HOUR);
    for (let i = 1; i <= 4; i++) await makeEvent(ctx, { title: `Same${i}`, startsAt: at });
    const p1 = await listUpcomingEventsPage(ctx.db, { now: NOW, page: 1, pageSize: 2 });
    const p2 = await listUpcomingEventsPage(ctx.db, { now: NOW, page: 2, pageSize: 2 });
    assert.deepEqual([...titles(p1.items), ...titles(p2.items)], ['Same1', 'Same2', 'Same3', 'Same4']);
  });

  test('without a page size, the list stops at PAGE_SIZES.list', async () => {
    const ctx = await setup();
    await makeMany(ctx, PAGE_SIZES.list + 3);
    assert.equal((await listUpcomingEvents(ctx.db, { now: NOW })).length, PAGE_SIZES.list);
    const page = await listUpcomingEventsPage(ctx.db, { now: NOW });
    assert.equal(page.hasMore, true);
  });

  test('filters still apply before paging', async () => {
    const ctx = await setup();
    await makeMany(ctx, 3, { category: 'sports' });
    await makeMany(ctx, 3, { category: 'career' });
    const page = await listUpcomingEventsPage(ctx.db, { now: NOW, category: 'career', pageSize: 2 });
    assert.equal(page.items.length, 2);
    assert.ok(page.items.every((e) => e.category === 'career'));
    assert.equal(page.hasMore, true);
  });
});

describe('the calendar', () => {
  test('caps each view and says when the cap was reached', async () => {
    const ctx = await setup();
    await makeMany(ctx, 4);
    const range = { start: NOW, end: new Date(NOW.getTime() + 7 * 24 * HOUR) };
    const capped = await listEventsInRangeCapped(ctx.db, { ...range, limit: 3 });
    assert.deepEqual([titles(capped.items), capped.truncated], [['E1', 'E2', 'E3'], true]);
    const fits = await listEventsInRangeCapped(ctx.db, { ...range, limit: 4 });
    assert.equal(fits.truncated, false);
  });
});

describe('the home dashboard', () => {
  test('returns at most PAGE_SIZES.dashboard events', async () => {
    const ctx = await setup();
    await makeMany(ctx, PAGE_SIZES.dashboard + 2);
    assert.equal((await getUpcomingEvents(ctx.db, { now: NOW })).length, PAGE_SIZES.dashboard);
  });
});

describe('My events', () => {
  test('each section pages on its own', async () => {
    const ctx = await setup();
    const ids = await makeMany(ctx, 3, { capacity: 10 });
    for (const id of ids) await signUp(ctx.db, ctx.as('student'), id, { now: NOW });
    const mine1 = await getMyEvents(ctx.db, ctx.as('student'), { now: NOW, pageSize: 2 });
    assert.deepEqual(titles(mine1.going), ['E1', 'E2']);
    assert.equal(mine1.pages.going.hasMore, true);
    assert.equal(mine1.pages.waitlist.hasMore, false);
    assert.equal(mine1.organizing, null);
    assert.equal(mine1.pages.organizing, null);
    const mine2 = await getMyEvents(ctx.db, ctx.as('student'), { now: NOW, pageSize: 2, pages: { going: 2 } });
    assert.deepEqual(titles(mine2.going), ['E3']);
    assert.equal(mine2.pages.going.page, 2);
  });

  test('waitlist places are right on every page', async () => {
    const ctx = await setup();
    const ids = await makeMany(ctx, 3, { capacity: 1 });
    for (const id of ids) {
      await signUp(ctx.db, ctx.as('s2'), id, { now: NOW }); // takes the spot
      await signUp(ctx.db, ctx.as('s3'), id, { now: NOW }); // waitlist #1
      await signUp(ctx.db, ctx.as('student'), id, { now: NOW }); // waitlist #2
    }
    const p1 = await getMyEvents(ctx.db, ctx.as('student'), { now: NOW, pageSize: 2 });
    const p2 = await getMyEvents(ctx.db, ctx.as('student'), { now: NOW, pageSize: 2, pages: { waitlist: 2 } });
    assert.deepEqual(p1.waitlist.map((e) => [e.title, e.position]), [['E1', 2], ['E2', 2]]);
    assert.deepEqual(p2.waitlist.map((e) => [e.title, e.position]), [['E3', 2]]);
  });

  test('organizers page through their own events', async () => {
    const ctx = await setup();
    await makeMany(ctx, 3);
    const mine = await getMyEvents(ctx.db, ctx.as('leader'), { now: NOW, pageSize: 2, pages: { organizing: 2 } });
    assert.deepEqual(titles(mine.organizing), ['E3']);
    assert.equal(mine.pages.organizing.hasMore, false);
  });
});
