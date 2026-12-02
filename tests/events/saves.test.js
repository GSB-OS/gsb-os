// Saved events (the star): saves.ts, My events' Saved section and the event
// page, against a real Postgres in memory (PGlite).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { setup, makeEvent, NOW, HOUR } from './helpers.js';
import { setSaved, savedEventIds, SAVE_LIMITS } from '../../lib/events/saves.ts';
import { getEventDetail, getMyEvents } from '../../lib/events/queries.ts';
import { noticeFor } from '../../lib/events/notices.ts';

const at = { now: NOW };
const later = (h) => new Date(NOW.getTime() + h * HOUR);

describe('saving an event', () => {
  test('save and unsave; doing either twice changes nothing', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx);
    const me = ctx.as('student');
    assert.deepEqual(await setSaved(ctx.db, me, id, true, at), { ok: true, saved: true });
    assert.deepEqual(await setSaved(ctx.db, me, id, true, at), { ok: true, saved: true });
    assert.deepEqual([...(await savedEventIds(ctx.db, me.id, [id]))], [id]);
    assert.deepEqual(await setSaved(ctx.db, me, id, false, at), { ok: true, saved: false });
    assert.deepEqual(await setSaved(ctx.db, me, id, false, at), { ok: true, saved: false });
    assert.equal((await savedEventIds(ctx.db, me.id, [id])).size, 0);
  });

  test('signed out or a missing event: refused', async () => {
    const ctx = await setup();
    assert.deepEqual(await setSaved(ctx.db, null, 1, true, at), { ok: false, reason: 'not_signed_in' });
    assert.deepEqual(await setSaved(ctx.db, ctx.as('student'), 999999, true, at), { ok: false, reason: 'not_found' });
  });

  test(`at most ${SAVE_LIMITS.perUser} upcoming saved events; past ones don't count`, async () => {
    const ctx = await setup();
    const me = ctx.as('student');
    const past = await makeEvent(ctx, { startsAt: new Date(NOW.getTime() - 5 * HOUR) });
    const a = await makeEvent(ctx, { startsAt: later(24) });
    const b = await makeEvent(ctx, { startsAt: later(25) });
    const c = await makeEvent(ctx, { startsAt: later(26) });
    const two = { ...at, limit: 2 };
    assert.equal((await setSaved(ctx.db, me, past, true, two)).ok, true);
    assert.equal((await setSaved(ctx.db, me, a, true, two)).ok, true);
    assert.equal((await setSaved(ctx.db, me, b, true, two)).ok, true);
    assert.deepEqual(await setSaved(ctx.db, me, c, true, two), { ok: false, reason: 'save_limit' });
    // Saving one that's already saved is still fine at the limit.
    assert.deepEqual(await setSaved(ctx.db, me, a, true, two), { ok: true, saved: true });
    assert.equal(noticeFor('save_limit', { waitlistPosition: null }).variant, 'error');
  });

  test('private to each student', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx);
    await setSaved(ctx.db, ctx.as('student'), id, true, at);
    assert.equal((await savedEventIds(ctx.db, ctx.ids.s2, [id])).size, 0);
    assert.equal((await getEventDetail(ctx.db, id, ctx.as('student'), at)).saved, true);
    assert.equal((await getEventDetail(ctx.db, id, ctx.as('s2'), at)).saved, false);
    assert.equal((await getEventDetail(ctx.db, id, null, at)).saved, false);
  });

  test('deleting the event or the account deletes the saves', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx);
    const other = await makeEvent(ctx, { startsAt: later(30) });
    await setSaved(ctx.db, ctx.as('student'), id, true, at);
    await setSaved(ctx.db, ctx.as('s2'), other, true, at);
    await ctx.db.query('delete from events where id = $1', [id]);
    await ctx.db.query('delete from users where id = $1', [ctx.ids.s2]);
    assert.deepEqual(await ctx.db.query('select * from event_saves'), []);
  });
});

describe("My events' Saved section", () => {
  test('upcoming saved events, soonest first; ended ones drop off', async () => {
    const ctx = await setup();
    const me = ctx.as('student');
    const ended = await makeEvent(ctx, { title: 'Ended', startsAt: new Date(NOW.getTime() - 5 * HOUR) });
    const second = await makeEvent(ctx, { title: 'Second', startsAt: later(48) });
    const first = await makeEvent(ctx, { title: 'First', startsAt: later(24) });
    await makeEvent(ctx, { title: 'Not saved', startsAt: later(30) });
    for (const id of [ended, second, first]) await setSaved(ctx.db, me, id, true, at);
    const mine = await getMyEvents(ctx.db, me, at);
    assert.deepEqual(mine.saved.map((e) => e.title), ['First', 'Second']);
  });
});
