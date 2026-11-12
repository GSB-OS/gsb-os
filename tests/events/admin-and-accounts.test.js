// Admin removal and account deletion, against a real Postgres in memory.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { setup, makeEvent, signupsOf, NOW, HOUR } from './helpers.js';
import { cancelEvent, releaseAccountSignups, removeEvent, signUp, canRemoveEvent } from '../../lib/events/mutations.ts';

const at = { now: NOW };
const later = (h) => ({ now: new Date(NOW.getTime() + h * HOUR) });

describe('removeEvent (admins only)', () => {
  test('an admin removes any event, with its sign-ups', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx); // the leader's event
    await signUp(ctx.db, ctx.as('student'), id, at);
    assert.deepEqual(await removeEvent(ctx.db, ctx.as('admin'), id), { ok: true, title: 'Test event' });
    assert.equal((await ctx.db.query('select count(*)::int as n from events where id = $1', [id]))[0].n, 0);
    assert.deepEqual(await signupsOf(ctx.db, id), []);
  });

  test('works on cancelled and past events too (moderation)', async () => {
    const ctx = await setup();
    const off = await makeEvent(ctx, { status: 'cancelled' });
    const past = await makeEvent(ctx, { startsAt: new Date(NOW.getTime() - 48 * HOUR) });
    assert.equal((await removeEvent(ctx.db, ctx.as('admin'), off)).ok, true);
    assert.equal((await removeEvent(ctx.db, ctx.as('admin'), past)).ok, true);
  });

  test('students and group leaders, even the organizer, are refused', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx);
    for (const key of ['student', 'leader']) {
      assert.deepEqual(await removeEvent(ctx.db, ctx.as(key), id), { ok: false, refusal: 'cannot_remove' });
      assert.equal(canRemoveEvent(ctx.as(key)), false);
    }
    assert.deepEqual(await removeEvent(ctx.db, null, id), { ok: false, refusal: 'not_signed_in' });
    assert.equal((await ctx.db.query('select count(*)::int as n from events'))[0].n, 1);
  });

  test('a missing event is not_found', async () => {
    const ctx = await setup();
    assert.deepEqual(await removeEvent(ctx.db, ctx.as('admin'), 999999), { ok: false, refusal: 'not_found' });
  });

  test('cancelling is different: the event stays, as cancelled', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx);
    await cancelEvent(ctx.db, ctx.as('leader'), id, at);
    assert.equal((await ctx.db.query('select status from events where id = $1', [id]))[0].status, 'cancelled');
  });
});

describe('account deletion', () => {
  /** What the foundation's "delete account" does: release, then delete, in one transaction. */
  async function deleteAccount(db, userId, now = NOW) {
    return db.transaction(async (tx) => {
      const promoted = await releaseAccountSignups(tx, userId, { now });
      await tx.query('delete from users where id = $1', [userId]);
      return promoted;
    });
  }

  test("deletes the user's sign-ups and promotes the next waitlisted students", async () => {
    const ctx = await setup();
    const soccer = await makeEvent(ctx, { title: 'Soccer', capacity: 2 });
    const patio = await makeEvent(ctx, { title: 'Patio', capacity: null });
    const trip = await makeEvent(ctx, { title: 'Trip', capacity: 1 });
    for (const [i, key] of ['student', 's2', 's3', 's4'].entries()) await signUp(ctx.db, ctx.as(key), soccer, later(i * 0.01));
    await signUp(ctx.db, ctx.as('student'), patio, at);
    await signUp(ctx.db, ctx.as('s2'), trip, at);
    await signUp(ctx.db, ctx.as('student'), trip, later(0.01)); // student waitlisted on the trip

    const promoted = await deleteAccount(ctx.db, ctx.ids.student);

    assert.deepEqual([...promoted], [[soccer, [ctx.ids.s3]]]);
    assert.deepEqual(await signupsOf(ctx.db, soccer), [
      [ctx.ids.s2, 'going'], [ctx.ids.s3, 'going'], [ctx.ids.s4, 'waitlist'],
    ]);
    assert.deepEqual(await signupsOf(ctx.db, patio), []);
    assert.deepEqual(await signupsOf(ctx.db, trip), [[ctx.ids.s2, 'going']]);
    const [{ n }] = await ctx.db.query('select count(*)::int as n from event_signups where user_id = $1', [ctx.ids.student]);
    assert.equal(n, 0);
  });

  test('nobody is promoted into a past or cancelled event', async () => {
    const ctx = await setup();
    const soon = await makeEvent(ctx, { title: 'Soon', capacity: 1, startsAt: new Date(NOW.getTime() + 2 * HOUR) });
    const off = await makeEvent(ctx, { title: 'Off', capacity: 1 });
    for (const id of [soon, off]) {
      await signUp(ctx.db, ctx.as('student'), id, at);
      await signUp(ctx.db, ctx.as('s2'), id, later(0.01));
    }
    await ctx.db.query("update events set status = 'cancelled' where id = $1", [off]);
    const promoted = await deleteAccount(ctx.db, ctx.ids.student, new Date(NOW.getTime() + 3 * HOUR)); // "Soon" has started
    assert.equal(promoted.size, 0);
    assert.deepEqual(await signupsOf(ctx.db, soon), [[ctx.ids.s2, 'waitlist']]);
    assert.deepEqual(await signupsOf(ctx.db, off), [[ctx.ids.s2, 'waitlist']]);
  });

  test('events the user organized stay, with created_by set to null, and only an admin can manage them', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx, { title: 'Leader event', createdBy: ctx.ids.leader });
    await signUp(ctx.db, ctx.as('student'), id, at);
    await deleteAccount(ctx.db, ctx.ids.leader);
    const [row] = await ctx.db.query('select title, created_by, status from events where id = $1', [id]);
    assert.deepEqual(row, { title: 'Leader event', created_by: null, status: 'scheduled' });
    assert.deepEqual(await signupsOf(ctx.db, id), [[ctx.ids.student, 'going']]);
    assert.deepEqual(await cancelEvent(ctx.db, ctx.as('admin'), id, at), { ok: true });
  });

  test('if the account deletion fails, the sign-ups are left alone', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx, { capacity: 1 });
    await signUp(ctx.db, ctx.as('student'), id, at);
    await signUp(ctx.db, ctx.as('s2'), id, later(0.01));
    await assert.rejects(
      ctx.db.transaction(async (tx) => {
        await releaseAccountSignups(tx, ctx.ids.student, at);
        throw new Error('delete failed');
      }),
    );
    assert.deepEqual(await signupsOf(ctx.db, id), [[ctx.ids.student, 'going'], [ctx.ids.s2, 'waitlist']]);
  });

  test('a user with no sign-ups: nothing to do', async () => {
    const ctx = await setup();
    assert.equal((await deleteAccount(ctx.db, ctx.ids.s5)).size, 0);
  });
});
