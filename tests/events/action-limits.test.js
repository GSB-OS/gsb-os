// Per-user limits on Events actions (lib/events/limits.ts), against a real
// Postgres in memory.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { form, setup, makeEvent, NOW, HOUR } from './helpers.js';
import { createEvent, REFUSALS } from '../../lib/events/mutations.ts';
import { ACTION_LIMITS } from '../../lib/events/limits.ts';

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
