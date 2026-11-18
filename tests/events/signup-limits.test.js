// The sign-up and leave limit (lib/events/limits.ts; issue #72, SA-33):
// 30 per user per hour, logged in event_action_log, against a real Postgres
// in memory. The cron route that runs the daily cleanup is tested in
// cron-route.test.ts.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { setup as freshDb, makeEvent, signupsOf, NOW, HOUR } from './helpers.js';
import { leave, REFUSALS, signUp } from '../../lib/events/mutations.ts';
import { ACTION_LIMITS, pruneActionLog } from '../../lib/events/limits.ts';
import { noticeFor } from '../../lib/events/notices.ts';

const PER_HOUR = ACTION_LIMITS.signupLeavePerHour;
const MIN = 60 * 1000;
const at = (ms) => ({ now: new Date(NOW.getTime() + ms) });

/** A fresh database, closed when the test ends. */
async function setup(t) {
  const ctx = await freshDb();
  t.after(() => ctx.db.close());
  return ctx;
}

/** Signs `who` up for and out of `eventId` in turn: `n` actions a minute apart, from `start` ms after NOW. */
async function toggle(ctx, who, eventId, n, start = 0) {
  const results = [];
  for (let i = 0; i < n; i++) {
    const fn = i % 2 === 0 ? signUp : leave;
    results.push(await fn(ctx.db, ctx.as(who), eventId, at(start + i * MIN)));
  }
  return results;
}

const logCount = async (ctx, who) =>
  (await ctx.db.query('select count(*)::int as n from event_action_log where user_id = $1', [ctx.ids[who]]))[0].n;

describe('signing up and leaving: at most 30 per user per hour, together', () => {
  test('the limit is 30', () => assert.equal(PER_HOUR, 30));

  test('the 31st action within an hour is refused, with when to try again', async (t) => {
    const ctx = await setup(t);
    const eventId = await makeEvent(ctx, { capacity: null });
    const done = await toggle(ctx, 'student', eventId, PER_HOUR);
    assert.ok(done.every((r) => r.ok), 'the first 30 go through');
    assert.equal(await logCount(ctx, 'student'), PER_HOUR);

    // 30 actions end on a leave, so the 31st is a sign-up.
    const refused = await signUp(ctx.db, ctx.as('student'), eventId, at(PER_HOUR * MIN));
    assert.deepEqual(refused, { ok: false, reason: 'action_limit', retryAt: new Date(NOW.getTime() + HOUR) });
    assert.equal((await leave(ctx.db, ctx.as('student'), eventId, at(PER_HOUR * MIN))).reason, 'action_limit');
    // Refused attempts change nothing and aren't logged.
    assert.deepEqual(await signupsOf(ctx.db, eventId), []);
    assert.equal(await logCount(ctx, 'student'), PER_HOUR);
  });

  test('the message says the limit and the Pacific time to try again', () => {
    // NOW is 12:00 pm Pacific; the first action leaves the window at 1:00 pm.
    const until = String(NOW.getTime() + HOUR);
    assert.deepEqual(noticeFor('action_limit', { waitlistPosition: null, until }), {
      variant: 'error',
      title: "You've signed up or left events 30 times in the last hour. Try again after 1:00 pm.",
    });
    const evening = String(Date.parse('2026-11-10T02:00:00Z')); // 6:00 pm Pacific
    assert.equal(
      noticeFor('action_limit', { waitlistPosition: null, until: evening }).title,
      "You've signed up or left events 30 times in the last hour. Try again after 6:00 pm.",
    );
    assert.doesNotMatch(REFUSALS.action_limit, /!/);
    // A missing or garbled ?until= still says what to do.
    for (const bad of [undefined, '', 'soon', '-5', ['1']]) {
      assert.match(noticeFor('action_limit', { waitlistPosition: null, until: bad }).title, /Try again in an hour\.$/);
    }
  });

  test('actions older than an hour do not count: a rolling window', async (t) => {
    const ctx = await setup(t);
    const eventId = await makeEvent(ctx, { capacity: null });
    await toggle(ctx, 'student', eventId, PER_HOUR);
    assert.equal((await signUp(ctx.db, ctx.as('student'), eventId, at(HOUR - 1))).ok, false);
    // An hour after the first action, it no longer counts.
    assert.equal((await signUp(ctx.db, ctx.as('student'), eventId, at(HOUR))).ok, true);
    // That took the one free slot; the next opens when the second action is an hour old.
    const next = await leave(ctx.db, ctx.as('student'), eventId, at(HOUR + 1));
    assert.equal(next.reason, 'action_limit');
    assert.deepEqual(next.retryAt, new Date(NOW.getTime() + HOUR + MIN));
  });

  test('actions logged more than an hour ago do not count', async (t) => {
    const ctx = await setup(t);
    const eventId = await makeEvent(ctx, { capacity: null });
    for (let i = 0; i < PER_HOUR * 2; i++) {
      await ctx.db.query("insert into event_action_log (user_id, action, created_at) values ($1, 'signup', $2)", [
        ctx.ids.student, new Date(NOW.getTime() - HOUR - i * MIN),
      ]);
    }
    assert.equal((await signUp(ctx.db, ctx.as('student'), eventId, at(0))).ok, true);
  });

  test('every attempt counts, including ones refused for another reason', async (t) => {
    const ctx = await setup(t);
    const eventId = await makeEvent(ctx, { capacity: null });
    for (let i = 0; i < PER_HOUR; i++) {
      // Not signed up, so each leave is refused, but each one still locked the event.
      assert.equal((await leave(ctx.db, ctx.as('student'), eventId, at(i * MIN))).reason, 'not_signed_up');
    }
    assert.equal((await signUp(ctx.db, ctx.as('student'), eventId, at(PER_HOUR * MIN))).reason, 'action_limit');
  });

  test('counted per user: one student at the limit does not block another', async (t) => {
    const ctx = await setup(t);
    const eventId = await makeEvent(ctx, { capacity: null });
    await toggle(ctx, 'student', eventId, PER_HOUR);
    assert.equal((await signUp(ctx.db, ctx.as('s2'), eventId, at(PER_HOUR * MIN))).ok, true);
  });

  test('requests at the same moment cannot get past the limit', async (t) => {
    const ctx = await setup(t);
    const events = [];
    for (let i = 0; i < 6; i++) events.push(await makeEvent(ctx, { capacity: null }));
    await toggle(ctx, 'student', events[0], PER_HOUR - 2); // 28 used
    const racing = await Promise.all(
      events.slice(1).map((id) => signUp(ctx.db, ctx.as('student'), id, at(PER_HOUR * MIN))),
    );
    assert.equal(racing.filter((r) => r.ok).length, 2);
    assert.equal(racing.filter((r) => r.reason === 'action_limit').length, 3);
    assert.equal(await logCount(ctx, 'student'), PER_HOUR);
  });

  test('the daily cleanup deletes log rows older than a day and keeps the rest', async (t) => {
    const ctx = await setup(t);
    const log = (who, ms) =>
      ctx.db.query("insert into event_action_log (user_id, action, created_at) values ($1, 'leave', $2)", [
        ctx.ids[who], new Date(NOW.getTime() + ms),
      ]);
    await log('student', -25 * HOUR);
    await log('s2', -24 * HOUR - 1);
    await log('student', -23 * HOUR);
    await log('student', -MIN);
    assert.equal(await pruneActionLog(ctx.db, { now: NOW }), 2);
    const left = await ctx.db.query('select user_id, created_at from event_action_log order by created_at');
    assert.deepEqual(
      left.map((r) => [r.user_id, new Date(r.created_at).getTime()]),
      [[ctx.ids.student, NOW.getTime() - 23 * HOUR], [ctx.ids.student, NOW.getTime() - MIN]],
    );
    assert.equal(await pruneActionLog(ctx.db, { now: NOW }), 0);
  });

  test("deleting an account deletes that student's log rows", async (t) => {
    const ctx = await setup(t);
    const eventId = await makeEvent(ctx, { capacity: null });
    await toggle(ctx, 'student', eventId, 3);
    await toggle(ctx, 's2', eventId, 1);
    await ctx.db.query('delete from users where id = $1', [ctx.ids.student]);
    const rows = await ctx.db.query('select user_id from event_action_log');
    assert.deepEqual(rows.map((r) => r.user_id), [ctx.ids.s2]);
  });
});
