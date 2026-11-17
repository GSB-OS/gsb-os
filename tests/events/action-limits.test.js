// Per-user limits on Events actions (lib/events/limits.ts): creating events,
// and signing up for and leaving them. Against a real Postgres in memory.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { form, setup, makeEvent, signupsOf, NOW, HOUR } from './helpers.js';
import { createEvent, leave, REFUSALS, signUp } from '../../lib/events/mutations.ts';
import { ACTION_LIMITS, pruneEventActions } from '../../lib/events/limits.ts';
import { noticeFor, parseUntilParam } from '../../lib/events/notices.ts';

const LIMIT = ACTION_LIMITS.createPerDay;
const MIN = 60 * 1000;
const at = (ms) => ({ now: new Date(NOW.getTime() + ms) });

/** Creates `n` events as `who`, a minute apart starting at `start` ms after NOW. */
async function createMany(ctx, who, n, start = 0) {
  const results = [];
  for (let i = 0; i < n; i++) results.push(await createEvent(ctx.db, ctx.as(who), form(), at(start + i * MIN)));
  return results;
}

describe('creating events: at most 10 per user per 24 hours', () => {
  test('the limit is 10', () => assert.equal(LIMIT, 10));

  test(`the first ${LIMIT} go through; the next is refused with when to try again`, async () => {
    const ctx = await setup();
    const made = await createMany(ctx, 'leader', LIMIT);
    assert.ok(made.every((r) => r.ok));
    const refused = await createEvent(ctx.db, ctx.as('leader'), form(), at(LIMIT * MIN));
    assert.equal(refused.ok, false);
    assert.equal(refused.refusal, 'create_limit');
    // The first one leaves the 24-hour window 24 hours after it was created.
    assert.deepEqual(refused.retryAt, new Date(NOW.getTime() + 24 * HOUR));
    const [{ n }] = await ctx.db.query('select count(*)::int as n from events where created_by = $1', [ctx.ids.leader]);
    assert.equal(n, LIMIT);
  });

  test('a rolling window: one more opens up as each event turns 24 hours old', async () => {
    const ctx = await setup();
    await createMany(ctx, 'leader', LIMIT);
    assert.equal((await createEvent(ctx.db, ctx.as('leader'), form(), at(24 * HOUR - MIN))).ok, false);
    assert.equal((await createEvent(ctx.db, ctx.as('leader'), form(), at(24 * HOUR + 1))).ok, true);
    // That used the one free slot; the next opens when the second event turns 24 hours old.
    const next = await createEvent(ctx.db, ctx.as('leader'), form(), at(24 * HOUR + 2));
    assert.equal(next.ok, false);
    assert.deepEqual(next.retryAt, new Date(NOW.getTime() + 24 * HOUR + MIN));
  });

  test('counted per user: one leader at the limit does not block an admin', async () => {
    const ctx = await setup();
    await createMany(ctx, 'leader', LIMIT);
    assert.equal((await createEvent(ctx.db, ctx.as('admin'), form(), at(LIMIT * MIN))).ok, true);
  });

  test('admins have the same limit', async () => {
    const ctx = await setup();
    await createMany(ctx, 'admin', LIMIT);
    assert.equal((await createEvent(ctx.db, ctx.as('admin'), form(), at(LIMIT * MIN))).refusal, 'create_limit');
  });

  test('events older than 24 hours, and other users’ events, are not counted', async () => {
    const ctx = await setup();
    for (let i = 0; i < LIMIT; i++) {
      await ctx.db.query('update events set created_at = $1 where id = $2', [
        new Date(NOW.getTime() - 25 * HOUR), await makeEvent(ctx),
      ]);
      await makeEvent(ctx, { createdBy: ctx.ids.admin });
    }
    assert.equal((await createEvent(ctx.db, ctx.as('leader'), form(), at(0))).ok, true);
  });

  test('submits at the same moment cannot get past the limit', async () => {
    const ctx = await setup();
    await createMany(ctx, 'leader', LIMIT - 1);
    const racing = await Promise.all(
      Array.from({ length: 5 }, () => createEvent(ctx.db, ctx.as('leader'), form(), at(LIMIT * MIN))),
    );
    assert.equal(racing.filter((r) => r.ok).length, 1);
    assert.equal(racing.filter((r) => r.refusal === 'create_limit').length, 4);
  });

  test('the refusal follows the writing guide: plain, says the limit, no exclamation mark', () => {
    assert.equal(REFUSALS.create_limit, 'You can create up to 10 events a day.');
    assert.doesNotMatch(REFUSALS.create_limit, /!/);
  });

  test('students are still refused for their role, not the limit', async () => {
    const ctx = await setup();
    assert.equal((await createEvent(ctx.db, ctx.as('student'), form(), at(0))).refusal, 'cannot_create');
  });
});

describe('sign-up and leave: at most 30 requests per user per hour', () => {
  const PER_HOUR = ACTION_LIMITS.signupsPerHour;
  const SEC = 1000;
  const logCount = async (ctx, who) =>
    (await ctx.db.query('select count(*)::int as n from event_actions where user_id = $1', [ctx.ids[who]]))[0].n;

  /** Alternates sign up and leave on one event, a second apart: `n` requests in all. */
  async function churn(ctx, who, eventId, n, startMs = 0) {
    const results = [];
    for (let i = 0; i < n; i++) {
      const fn = i % 2 === 0 ? signUp : leave;
      results.push(await fn(ctx.db, ctx.as(who), eventId, at(startMs + i * SEC)));
    }
    return results;
  }

  test('the limit is 30, and sign-ups and leaves count together', async () => {
    assert.equal(PER_HOUR, 30);
    const ctx = await setup();
    const id = await makeEvent(ctx, { capacity: 10, startsAt: new Date(NOW.getTime() + 48 * HOUR) });
    const done = await churn(ctx, 'student', id, PER_HOUR);
    assert.ok(done.every((r) => r.ok));
    const refused = await signUp(ctx.db, ctx.as('student'), id, at(PER_HOUR * SEC));
    assert.equal(refused.ok, false);
    assert.equal(refused.reason, 'action_limit');
    // The first request leaves the one-hour window an hour after it was made.
    assert.deepEqual(refused.retryAt, new Date(NOW.getTime() + HOUR));
    const refusedLeave = await leave(ctx.db, ctx.as('student'), id, at(PER_HOUR * SEC));
    assert.equal(refusedLeave.reason, 'action_limit');
  });

  test('a refused request changes nothing and isn’t logged', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx, { capacity: 10, startsAt: new Date(NOW.getTime() + 48 * HOUR) });
    await churn(ctx, 'student', id, PER_HOUR); // ends after a leave: not signed up
    await signUp(ctx.db, ctx.as('student'), id, at(PER_HOUR * SEC));
    assert.deepEqual(await signupsOf(ctx.db, id), []);
    assert.equal(await logCount(ctx, 'student'), PER_HOUR);
  });

  test('a rolling hour: one more opens up as each request turns an hour old', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx, { capacity: 10, startsAt: new Date(NOW.getTime() + 48 * HOUR) });
    await churn(ctx, 'student', id, PER_HOUR);
    assert.equal((await signUp(ctx.db, ctx.as('student'), id, at(HOUR - SEC))).ok, false);
    assert.equal((await signUp(ctx.db, ctx.as('student'), id, at(HOUR + 1))).ok, true);
  });

  test('counted per user', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx, { capacity: 10, startsAt: new Date(NOW.getTime() + 48 * HOUR) });
    await churn(ctx, 'student', id, PER_HOUR);
    assert.equal((await signUp(ctx.db, ctx.as('s2'), id, at(PER_HOUR * SEC))).ok, true);
  });

  test('requests at the same moment cannot get past the limit', async () => {
    const ctx = await setup();
    const ids = [];
    for (let i = 0; i < 5; i++) ids.push(await makeEvent(ctx, { capacity: 10, startsAt: new Date(NOW.getTime() + 48 * HOUR) }));
    const spare = await makeEvent(ctx, { capacity: 10, startsAt: new Date(NOW.getTime() + 48 * HOUR) });
    await churn(ctx, 'student', spare, PER_HOUR - 1);
    const racing = await Promise.all(ids.map((id) => signUp(ctx.db, ctx.as('student'), id, at(PER_HOUR * SEC))));
    assert.equal(racing.filter((r) => r.ok).length, 1);
    assert.equal(racing.filter((r) => r.reason === 'action_limit').length, 4);
  });

  test('the cron deletes log rows older than a day, and keeps the rest', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx, { capacity: 10, startsAt: new Date(NOW.getTime() + 72 * HOUR) });
    await churn(ctx, 'student', id, 2);
    await churn(ctx, 'student', id, 2, 25 * HOUR);
    assert.equal(await pruneEventActions(ctx.db, at(49 * HOUR)), 2);
    assert.equal(await logCount(ctx, 'student'), 2);
  });

  test('deleting an account deletes its log rows', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx, { capacity: 10, startsAt: new Date(NOW.getTime() + 48 * HOUR) });
    await churn(ctx, 's2', id, 3);
    await ctx.db.query('delete from users where id = $1', [ctx.ids.s2]);
    assert.equal(await logCount(ctx, 's2'), 0);
  });

  test('the message says the limit and when to try again, per the writing guide', () => {
    assert.equal(REFUSALS.action_limit, 'You can sign up for or leave events up to 30 times an hour.');
    const retryAt = new Date('2026-11-10T02:00:00Z'); // 6:00 pm Pacific
    const notice = noticeFor('action_limit', { waitlistPosition: null, retryAt });
    assert.deepEqual(notice, { variant: 'error', title: REFUSALS.action_limit, body: 'Try again after 6:00 pm.' });
    assert.equal(noticeFor('action_limit', { waitlistPosition: null }).body, 'Try again in an hour.');
    for (const text of [notice.title, notice.body]) assert.doesNotMatch(text, /!/);
  });

  test('&until= only accepts a time in the next hour', () => {
    const now = new Date('2026-11-10T01:30:00Z');
    assert.deepEqual(parseUntilParam(String(now.getTime() + 10 * 60 * 1000), now), new Date(now.getTime() + 10 * 60 * 1000));
    for (const bad of [undefined, '', 'abc', String(now.getTime() - 1), String(now.getTime() + 2 * HOUR), '1'.repeat(14)]) {
      assert.equal(parseUntilParam(bad, now), null, String(bad));
    }
  });
});
