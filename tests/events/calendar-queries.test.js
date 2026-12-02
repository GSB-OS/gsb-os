// Calendar range queries, My events (with waitlist position) and
// getUpcomingEvents() against a real Postgres in memory (PGlite).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { setup, makeEvent, NOW, HOUR } from './helpers.js';
import { signUp, leave } from '../../lib/events/mutations.ts';
import { getMyEvents, getUpcomingEvents, listEventsInRange, listUpcomingEvents } from '../../lib/events/queries.ts';
import { groupByPacificDay, monthGridRange, pacificDateKey, pacificToUtc, weekRange } from '../../lib/events/calendar.js';

/** Pacific wall-clock time as a UTC Date. */
const pt = (year, month, day, hour, minute = 0) => pacificToUtc({ year, month, day, hour, minute });
const titles = (events) => events.map((e) => e.title);

describe('calendar range queries', () => {
  test('month grid: includes the padding days, cut at Pacific midnight', async () => {
    const ctx = await setup();
    // November 2026's grid runs Mon, Oct 26 through Sun, Dec 6.
    await makeEvent(ctx, { title: 'Before grid', startsAt: pt(2026, 10, 25, 23, 30) });
    await makeEvent(ctx, { title: 'First grid day', startsAt: pt(2026, 10, 26, 0, 0) });
    await makeEvent(ctx, { title: 'Late on Nov 30', startsAt: pt(2026, 11, 30, 23, 30) });
    await makeEvent(ctx, { title: 'Last grid day', startsAt: pt(2026, 12, 6, 23, 59) });
    await makeEvent(ctx, { title: 'After grid', startsAt: pt(2026, 12, 7, 0, 0) });
    const events = await listEventsInRange(ctx.db, monthGridRange(2026, 11));
    assert.deepEqual(titles(events), ['First grid day', 'Late on Nov 30', 'Last grid day']);
  });

  test('events land on the Pacific day they start, not the UTC one', async () => {
    const ctx = await setup();
    // 11:30 pm Pacific on Mon, Nov 30 is already Tuesday in UTC.
    await makeEvent(ctx, { title: 'Late', startsAt: pt(2026, 11, 30, 23, 30) });
    const days = groupByPacificDay(await listEventsInRange(ctx.db, monthGridRange(2026, 11)));
    assert.deepEqual([...days.keys()], ['2026-11-30']);
  });

  test('week view: Monday to Sunday, including a daylight-saving change', async () => {
    const ctx = await setup();
    // Clocks fall back on Sun, Nov 1, 2026; that week runs Oct 26 – Nov 1.
    await makeEvent(ctx, { title: 'Sunday night', startsAt: pt(2026, 11, 1, 23, 0) });
    await makeEvent(ctx, { title: 'Next Monday', startsAt: pt(2026, 11, 2, 0, 0) });
    const week = weekRange({ year: 2026, month: 10, day: 28 });
    assert.equal((week.end - week.start) / HOUR, 169);
    assert.deepEqual(titles(await listEventsInRange(ctx.db, week)), ['Sunday night']);
  });

  test('cancelled events are included; category filters', async () => {
    const ctx = await setup();
    const at = pt(2026, 11, 12, 18);
    await makeEvent(ctx, { title: 'Off', status: 'cancelled', startsAt: at });
    await makeEvent(ctx, { title: 'Soccer', category: 'sports', startsAt: at });
    const range = weekRange({ year: 2026, month: 11, day: 12 });
    assert.deepEqual(titles(await listEventsInRange(ctx.db, range)), ['Off', 'Soccer']);
    assert.deepEqual(titles(await listEventsInRange(ctx.db, { ...range, category: 'sports' })), ['Soccer']);
    assert.equal((await listEventsInRange(ctx.db, range)).find((e) => e.title === 'Off').status, 'cancelled');
  });

  test('an empty month is an empty list', async () => {
    const ctx = await setup();
    assert.deepEqual(await listEventsInRange(ctx.db, monthGridRange(2027, 2)), []);
  });
});

describe('My events', () => {
  async function waitlisted() {
    const ctx = await setup();
    const soccer = await makeEvent(ctx, { title: 'Soccer', capacity: 1 });
    const later = (h) => ({ now: new Date(NOW.getTime() + h * HOUR) });
    for (const [i, key] of ['student', 's2', 's3', 's4'].entries()) await signUp(ctx.db, ctx.as(key), soccer, later(i * 0.01));
    return { ctx, soccer };
  }

  test('waitlist position is your place in line', async () => {
    const { ctx } = await waitlisted();
    const pos = async (key) => (await getMyEvents(ctx.db, ctx.as(key), { now: NOW })).waitlist.map((e) => e.position);
    assert.deepEqual(await pos('student'), []);
    assert.deepEqual(await pos('s2'), [1]);
    assert.deepEqual(await pos('s3'), [2]);
    assert.deepEqual(await pos('s4'), [3]);
  });

  test('positions move up when someone ahead leaves or is promoted', async () => {
    const { ctx, soccer } = await waitlisted();
    await leave(ctx.db, ctx.as('s3'), soccer, { now: NOW }); // s4 moves from 3rd to 2nd
    assert.deepEqual((await getMyEvents(ctx.db, ctx.as('s4'), { now: NOW })).waitlist.map((e) => e.position), [2]);
    await leave(ctx.db, ctx.as('student'), soccer, { now: NOW }); // s2 promoted, s4 now 1st
    const s2 = await getMyEvents(ctx.db, ctx.as('s2'), { now: NOW });
    assert.deepEqual([titles(s2.going), s2.waitlist], [['Soccer'], []]);
    assert.deepEqual((await getMyEvents(ctx.db, ctx.as('s4'), { now: NOW })).waitlist.map((e) => e.position), [1]);
  });

  test('going and waitlisted on different events; past events drop off; cancelled stay', async () => {
    const ctx = await setup();
    const open = await makeEvent(ctx, { title: 'Open', capacity: null });
    const past = await makeEvent(ctx, { title: 'Past', capacity: null, startsAt: new Date(NOW.getTime() - 5 * HOUR) });
    const off = await makeEvent(ctx, { title: 'Off', capacity: null });
    await signUp(ctx.db, ctx.as('student'), open, { now: NOW });
    await signUp(ctx.db, ctx.as('student'), past, { now: new Date(NOW.getTime() - 6 * HOUR) });
    await signUp(ctx.db, ctx.as('student'), off, { now: NOW });
    await ctx.db.query("update events set status = 'cancelled' where id = $1", [off]);
    const mine = await getMyEvents(ctx.db, ctx.as('student'), { now: NOW });
    assert.deepEqual(titles(mine.going), ['Open', 'Off']);
    assert.equal(mine.going[1].status, 'cancelled');
  });

  test('"Events you organize" only for leaders and admins, their own events', async () => {
    const ctx = await setup();
    await makeEvent(ctx, { title: 'Leader event', createdBy: ctx.ids.leader });
    await makeEvent(ctx, { title: 'Admin event', createdBy: ctx.ids.admin });
    assert.equal((await getMyEvents(ctx.db, ctx.as('student'), { now: NOW })).organizing, null);
    assert.deepEqual(titles((await getMyEvents(ctx.db, ctx.as('leader'), { now: NOW })).organizing), ['Leader event']);
    assert.deepEqual(titles((await getMyEvents(ctx.db, ctx.as('admin'), { now: NOW })).organizing), ['Admin event']);
  });

  test('nothing signed up: every list is empty', async () => {
    const ctx = await setup();
    const mine = await getMyEvents(ctx.db, ctx.as('leader'), { now: NOW });
    assert.deepEqual(mine, { saved: [], going: [], waitlist: [], organizing: [] });
  });
});

describe('getUpcomingEvents (home dashboard)', () => {
  test("today (even earlier today) through the next 7 days, scheduled only, soonest first", async () => {
    const ctx = await setup();
    // NOW is Mon, Nov 9 at noon Pacific. The window is Nov 9 00:00 to Nov 17 00:00.
    await makeEvent(ctx, { title: 'Yesterday', startsAt: pt(2026, 11, 8, 18) });
    await makeEvent(ctx, { title: 'This morning', startsAt: pt(2026, 11, 9, 8) });
    await makeEvent(ctx, { title: 'Day 7 late', startsAt: pt(2026, 11, 16, 23, 30) });
    await makeEvent(ctx, { title: 'Day 8', startsAt: pt(2026, 11, 17, 0, 0) });
    await makeEvent(ctx, { title: 'Cancelled', startsAt: pt(2026, 11, 10, 18), status: 'cancelled' });
    await makeEvent(ctx, { title: 'Tomorrow', startsAt: pt(2026, 11, 10, 9) });
    const events = await getUpcomingEvents(ctx.db, { now: NOW });
    assert.deepEqual(titles(events), ['This morning', 'Tomorrow', 'Day 7 late']);
    assert.ok(events.every((e) => e.status === 'scheduled'));
  });

  test('uses the Pacific date, so late evening still counts as today', async () => {
    const ctx = await setup();
    const lateNight = pt(2026, 11, 9, 23, 0); // already Nov 10 in UTC
    await makeEvent(ctx, { title: 'Earlier tonight', startsAt: pt(2026, 11, 9, 20) });
    const events = await getUpcomingEvents(ctx.db, { now: lateNight });
    assert.deepEqual(titles(events), ['Earlier tonight']);
    assert.equal(pacificDateKey(events[0].startsAt), '2026-11-09');
  });

  test('nothing coming up is an empty list', async () => {
    const ctx = await setup();
    assert.deepEqual(await getUpcomingEvents(ctx.db, { now: NOW }), []);
  });
});

describe('list cards: academic calendar rows and hosts (user test, Dec 2)', () => {
  /** An event the importer took from the GSB website, as it stores it. */
  const fromGsbSite = (ctx, externalId, title, startsAt) =>
    ctx.db.query(
      `insert into events (source, external_id, external_url, title, category, starts_at, ends_at, last_imported_at)
       values ('gsb_site', $1, 'https://www.gsb.stanford.edu/events', $2, 'academic', $3, $4, $5)`,
      [externalId, title, startsAt, new Date(startsAt.getTime() + 24 * HOUR), NOW],
    );

  test('the list and Home leave out Exams and recesses; the calendar keeps them', async () => {
    const ctx = await setup();
    await fromGsbSite(ctx, 'calendar:2026-11-12:exams', 'Exams', pt(2026, 11, 12, 0));
    await fromGsbSite(ctx, 'calendar:2026-11-13:winter-recess-no-classes', 'Winter Recess | No Classes', pt(2026, 11, 13, 0));
    await fromGsbSite(ctx, '/events/ai-summit', 'AI Summit', pt(2026, 11, 12, 9));
    await makeEvent(ctx, { title: 'Board game night', startsAt: pt(2026, 11, 12, 19) });
    assert.deepEqual(titles(await listUpcomingEvents(ctx.db, { now: NOW })), ['AI Summit', 'Board game night']);
    assert.deepEqual(titles(await getUpcomingEvents(ctx.db, { now: NOW })), ['AI Summit', 'Board game night']);
    assert.deepEqual(titles(await listEventsInRange(ctx.db, weekRange({ year: 2026, month: 11, day: 12 }))), [
      'Exams', 'AI Summit', 'Board game night', 'Winter Recess | No Classes',
    ]);
  });

  test('host: the group, or who posted a shared event; null for Stanford calendars and events with no group', async () => {
    const ctx = await setup();
    const groupId = Object.values(ctx.groups)[0];
    const [{ name }] = await ctx.db.query('select name from groups where id = $1', [groupId]);
    await makeEvent(ctx, { title: 'Group event', groupId });
    await makeEvent(ctx, { title: 'No group', startsAt: new Date(NOW.getTime() + 25 * HOUR) });
    const at = new Date(NOW.getTime() + 26 * HOUR);
    await ctx.db.query(
      `insert into events (source, external_id, external_url, title, description, category, starts_at, ends_at, posted_by)
       values ('blast', 'b1', 'https://partiful.com/e/x', 'Shared', $1, 'social', $2, $3, 'Gaming Club')`,
      ['x'.repeat(500), at, new Date(at.getTime() + HOUR)],
    );
    await fromGsbSite(ctx, '/events/ai-summit', 'Imported', new Date(NOW.getTime() + 27 * HOUR));
    const events = await listUpcomingEvents(ctx.db, { now: NOW });
    assert.deepEqual(events.map((e) => [e.title, e.host]), [
      ['Group event', name], ['No group', null], ['Shared', 'Gaming Club'], ['Imported', null],
    ]);
    // Only the start of the description comes back, for the card.
    assert.equal(events[2].description.length, 300);
  });
});
