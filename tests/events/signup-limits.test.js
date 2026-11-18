// The per-user limit on signing up for and leaving events (lib/events/limits.ts,
// issue #72, SA-33), against a real Postgres in memory.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { setup, makeEvent, signupsOf, NOW, HOUR } from './helpers.js';
import { leave, signUp, REFUSALS } from '../../lib/events/mutations.ts';
import { ACTION_LIMITS } from '../../lib/events/limits.ts';
import { noticeFor } from '../../lib/events/notices.ts';

const LIMIT = ACTION_LIMITS.signupActionsPerHour;
const SEC = 1000;
const at = (ms) => ({ now: new Date(NOW.getTime() + ms) });

/** Signs `who` up for and out of one event until `n` actions are used, a second apart. */
async function toggle(ctx, who, eventId, n, start = 0) {
  const results = [];
  for (let i = 0; i < n; i++) {
    const act = i % 2 === 0 ? signUp : leave;
    results.push(await act(ctx.db, ctx.as(who), eventId, at(start + i * SEC)));
  }
  return results;
}

const counted = async (ctx, who) =>
  (await ctx.db.query('select count(*)::int as n from event_signup_actions where user_id = $1', [ctx.ids[who]]))[0].n;

describe('sign-up and leave: at most 30 per user per hour, together', () => {
  test('the limit is 30', () => assert.equal(LIMIT, 30));

  test(`the first ${LIMIT} go through; the next is refused with when to try again`, async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx, { capacity: null });
    const done = await toggle(ctx, 'student', id, LIMIT);
    assert.ok(done.every((r) => r.ok));
    // 30 actions ending on a leave: not signed up now.
    assert.deepEqual(await signupsOf(ctx.db, id), []);
    const refused = await signUp(ctx.db, ctx.as('student'), id, at(LIMIT * SEC));
    assert.equal(refused.ok, false);
    assert.equal(refused.reason, 'signup_limit');
    assert.deepEqual(refused.retryAt, new Date(NOW.getTime() + HOUR));
    assert.deepEqual(await signupsOf(ctx.db, id), [], 'a refused sign-up adds no row');
  });

  test('leaving is refused too at the limit, and keeps the sign-up', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx, { capacity: null });
    await toggle(ctx, 'student', id, LIMIT - 1); // ends signed up
    assert.deepEqual(await signupsOf(ctx.db, id), [[ctx.ids.student, 'going']]);
    const other = await makeEvent(ctx, { capacity: null });
    assert.equal((await signUp(ctx.db, ctx.as('student'), other, at(LIMIT * SEC))).ok, true);
    const refused = await leave(ctx.db, ctx.as('student'), id, at((LIMIT + 1) * SEC));
    assert.equal(refused.reason, 'signup_limit');
    assert.deepEqual(await signupsOf(ctx.db, id), [[ctx.ids.student, 'going']]);
  });

  test('a rolling window: a slot opens as each action turns an hour old, and old rows are deleted', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx, { capacity: null });
    await toggle(ctx, 'student', id, LIMIT);
    assert.equal((await signUp(ctx.db, ctx.as('student'), id, at(HOUR - SEC))).ok, false);
    assert.equal((await signUp(ctx.db, ctx.as('student'), id, at(HOUR + 1))).ok, true);
    // The first action (at NOW) is past the window, so it was deleted.
    assert.equal(await counted(ctx, 'student'), LIMIT);
    const next = await leave(ctx.db, ctx.as('student'), id, at(HOUR + 2));
    assert.equal(next.reason, 'signup_limit');
    assert.deepEqual(next.retryAt, new Date(NOW.getTime() + HOUR + SEC));
  });

  test('only changes count: signing up again, and refused actions, use no slot', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx, { capacity: null });
    assert.equal((await signUp(ctx.db, ctx.as('student'), id, at(0))).ok, true);
    for (let i = 1; i <= 40; i++) {
      const again = await signUp(ctx.db, ctx.as('student'), id, at(i * SEC));
      assert.equal(again.alreadySignedUp, true);
    }
    const notSignedUp = await makeEvent(ctx, { capacity: null });
    assert.equal((await leave(ctx.db, ctx.as('student'), notSignedUp, at(50 * SEC))).reason, 'not_signed_up');
    assert.equal(await counted(ctx, 'student'), 1);
  });

  test('counted per user: one student at the limit does not block another', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx, { capacity: null });
    await toggle(ctx, 'student', id, LIMIT);
    assert.equal((await signUp(ctx.db, ctx.as('s2'), id, at(LIMIT * SEC))).ok, true);
  });

  test('promotion from the waitlist is not counted against the promoted student', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx, { capacity: 1 });
    await signUp(ctx.db, ctx.as('student'), id, at(0));
    await signUp(ctx.db, ctx.as('s2'), id, at(SEC));
    const left = await leave(ctx.db, ctx.as('student'), id, at(2 * SEC));
    assert.deepEqual(left.promoted, [ctx.ids.s2]);
    assert.equal(await counted(ctx, 's2'), 1, 'only their own sign-up');
  });

  test('clicks at the same moment cannot get past the limit', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx, { capacity: null });
    await toggle(ctx, 'student', id, LIMIT - 2); // ends on a leave: not signed up
    const events = await Promise.all(Array.from({ length: 5 }, () => makeEvent(ctx, { capacity: null })));
    const racing = await Promise.all(events.map((e) => signUp(ctx.db, ctx.as('student'), e, at(LIMIT * SEC))));
    assert.equal(racing.filter((r) => r.ok).length, 2);
    assert.equal(racing.filter((r) => r.reason === 'signup_limit').length, 3);
    assert.equal(await counted(ctx, 'student'), LIMIT);
  });

  test('deleting the account deletes its counted actions', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx, { capacity: null });
    await toggle(ctx, 's2', id, 3);
    await ctx.db.query('delete from users where id = $1', [ctx.ids.s2]);
    assert.equal(await counted(ctx, 's2'), 0);
  });

  test('the event page shows the refusal and what to do', () => {
    assert.equal(REFUSALS.signup_limit, 'You can sign up for or leave events up to 30 times an hour.');
    assert.doesNotMatch(REFUSALS.signup_limit, /!/);
    const notice = noticeFor('signup_limit', { waitlistPosition: null });
    assert.equal(notice.variant, 'error');
    assert.equal(notice.title, REFUSALS.signup_limit);
    assert.match(notice.body, /try again/i);
  });
});
