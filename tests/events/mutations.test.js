// The Events server-action logic (lib/events/mutations.ts) against a real
// Postgres in memory: capacity, waitlist order, promotion, permissions, and
// cancelled and past events.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { setup, makeEvent, signupsOf, form, NOW, HOUR } from './helpers.js';
import {
  signUp, leave, createEvent, updateEvent, cancelEvent, parseEventId, REFUSALS,
} from '../../lib/events/mutations.ts';
import { getEventDetail, listUpcomingEvents } from '../../lib/events/queries.ts';

const at = { now: NOW };
const later = (h) => ({ now: new Date(NOW.getTime() + h * HOUR) });

describe('sign up', () => {
  test('going while there is room, then the waitlist, first come first served', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx, { capacity: 2 });
    const order = ['student', 's2', 's3', 's4', 's5'];
    const results = [];
    for (const [i, key] of order.entries()) results.push(await signUp(ctx.db, ctx.as(key), id, later(i * 0.01)));
    assert.deepEqual(results.map((r) => r.ok && r.status), ['going', 'going', 'waitlist', 'waitlist', 'waitlist']);
    assert.deepEqual(await signupsOf(ctx.db, id), order.map((k, i) => [ctx.ids[k], i < 2 ? 'going' : 'waitlist']));

    const detail = await getEventDetail(ctx.db, id, ctx.as('s4'), at);
    assert.deepEqual(detail.mine, { status: 'waitlist', position: 2 });
    assert.deepEqual(detail.counts, { going: 2, waitlist: 3, capacity: 2, spotsLeft: 0 });
  });

  test('no capacity means everyone is going', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx, { capacity: null });
    for (const key of ['student', 's2', 's3', 's4', 's5']) {
      assert.equal((await signUp(ctx.db, ctx.as(key), id, at)).status, 'going');
    }
  });

  test('signing up twice changes nothing', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx);
    await signUp(ctx.db, ctx.as('student'), id, at);
    assert.deepEqual(await signUp(ctx.db, ctx.as('student'), id, at), { ok: true, status: 'going', alreadySignedUp: true });
    assert.equal((await signupsOf(ctx.db, id)).length, 1);
  });

  test('refused: signed out, missing, cancelled, already started', async () => {
    const ctx = await setup();
    const open = await makeEvent(ctx);
    const cancelled = await makeEvent(ctx, { status: 'cancelled' });
    const started = await makeEvent(ctx, { startsAt: new Date(NOW.getTime() - HOUR) });
    assert.deepEqual(await signUp(ctx.db, null, open, at), { ok: false, reason: 'not_signed_in' });
    assert.deepEqual(await signUp(ctx.db, ctx.as('student'), 999999, at), { ok: false, reason: 'not_found' });
    assert.deepEqual(await signUp(ctx.db, ctx.as('student'), cancelled, at), { ok: false, reason: 'cancelled' });
    assert.deepEqual(await signUp(ctx.db, ctx.as('student'), started, at), { ok: false, reason: 'started' });
    assert.equal((await ctx.db.query('select count(*)::int as n from event_signups'))[0].n, 0);
  });
});

describe('leave', () => {
  async function fullEvent() {
    const ctx = await setup();
    const id = await makeEvent(ctx, { capacity: 2 });
    for (const [i, key] of ['student', 's2', 's3', 's4'].entries()) await signUp(ctx.db, ctx.as(key), id, later(i * 0.01));
    return { ctx, id };
  }

  test('a going student leaving promotes the oldest on the waitlist', async () => {
    const { ctx, id } = await fullEvent();
    assert.deepEqual(await leave(ctx.db, ctx.as('student'), id, at), { ok: true, promoted: [ctx.ids.s3] });
    assert.deepEqual(await signupsOf(ctx.db, id), [
      [ctx.ids.s2, 'going'], [ctx.ids.s3, 'going'], [ctx.ids.s4, 'waitlist'],
    ]);
  });

  test('leaving the waitlist promotes nobody and keeps the order', async () => {
    const { ctx, id } = await fullEvent();
    assert.deepEqual(await leave(ctx.db, ctx.as('s3'), id, at), { ok: true, promoted: [] });
    assert.deepEqual(await signupsOf(ctx.db, id), [
      [ctx.ids.student, 'going'], [ctx.ids.s2, 'going'], [ctx.ids.s4, 'waitlist'],
    ]);
    assert.deepEqual((await getEventDetail(ctx.db, id, ctx.as('s4'), at)).mine, { status: 'waitlist', position: 1 });
  });

  test('a new sign-up never jumps the waitlist after a spot frees', async () => {
    const { ctx, id } = await fullEvent();
    await leave(ctx.db, ctx.as('s4'), id, at); // waitlist: s3
    await leave(ctx.db, ctx.as('student'), id, at); // s3 promoted, nobody waiting, 0 spots
    assert.equal((await signUp(ctx.db, ctx.as('s5'), id, at)).status, 'waitlist');
  });

  test('capacity is never exceeded through any sequence', async () => {
    const { ctx, id } = await fullEvent();
    await leave(ctx.db, ctx.as('s2'), id, at);
    await signUp(ctx.db, ctx.as('s2'), id, at);
    await leave(ctx.db, ctx.as('s3'), id, at);
    await signUp(ctx.db, ctx.as('s5'), id, at);
    const going = (await signupsOf(ctx.db, id)).filter(([, s]) => s === 'going');
    assert.equal(going.length, 2);
  });

  test('refused: not signed up, cancelled, started', async () => {
    const { ctx, id } = await fullEvent();
    assert.deepEqual(await leave(ctx.db, ctx.as('s5'), id, at), { ok: false, reason: 'not_signed_up' });
    assert.deepEqual(await leave(ctx.db, ctx.as('student'), id, later(25)), { ok: false, reason: 'started' });
    await ctx.db.query("update events set status = 'cancelled' where id = $1", [id]);
    assert.deepEqual(await leave(ctx.db, ctx.as('student'), id, at), { ok: false, reason: 'cancelled' });
    assert.deepEqual(await leave(ctx.db, null, id, at), { ok: false, reason: 'not_signed_in' });
  });
});

describe('create', () => {
  test('only group leaders and admins, who become the organizer', async () => {
    const ctx = await setup();
    assert.deepEqual(await createEvent(ctx.db, ctx.as('student'), form(), at), { ok: false, refusal: 'cannot_create' });
    assert.deepEqual(await createEvent(ctx.db, null, form(), at), { ok: false, refusal: 'not_signed_in' });
    // Leaders host only under groups they lead (group-leaders.test.js).
    await ctx.db.query('insert into group_leaders (group_id, user_id) values ($1, $2)', [ctx.groups.clubA, ctx.ids.leader]);
    for (const key of ['leader', 'admin']) {
      const r = await createEvent(ctx.db, ctx.as(key), form({ groupId: String(ctx.groups.clubA) }), at);
      assert.equal(r.ok, true);
      const [row] = await ctx.db.query('select created_by, group_id, capacity, status from events where id = $1', [r.id]);
      assert.deepEqual(row, { created_by: ctx.ids[key], group_id: ctx.groups.clubA, capacity: 12, status: 'scheduled' });
    }
  });

  test('field errors from validation.js, and the host group has to exist', async () => {
    const ctx = await setup();
    const r = await createEvent(
      ctx.db, ctx.as('leader'), form({ title: 'ab', startsAt: '2026-11-01T10:00', capacity: '-1', groupId: '424242' }), at,
    );
    assert.equal(r.ok, false);
    assert.deepEqual(Object.keys(r.errors).sort(), ['capacity', 'groupId', 'startsAt', 'title']);
    assert.equal((await ctx.db.query('select count(*)::int as n from events'))[0].n, 0);
  });
});

describe('edit', () => {
  test('a leader edits their own events, an admin any; others are refused', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx); // organized by the leader
    const adminsOwn = await makeEvent(ctx, { createdBy: ctx.ids.admin });
    assert.deepEqual(await updateEvent(ctx.db, ctx.as('student'), id, form(), at), { ok: false, refusal: 'cannot_manage' });
    assert.deepEqual(await updateEvent(ctx.db, ctx.as('leader'), adminsOwn, form(), at), { ok: false, refusal: 'cannot_manage' });
    assert.equal((await updateEvent(ctx.db, ctx.as('leader'), id, form({ title: 'Renamed' }), at)).ok, true);
    assert.equal((await updateEvent(ctx.db, ctx.as('admin'), id, form({ title: 'By admin' }), at)).ok, true);
    assert.equal((await ctx.db.query('select title from events where id = $1', [id]))[0].title, 'By admin');
    assert.deepEqual(await updateEvent(ctx.db, ctx.as('admin'), 999999, form(), at), { ok: false, refusal: 'not_found' });
  });

  test('an event whose organizer deleted their account is admin-only', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx, { createdBy: null });
    assert.deepEqual(await updateEvent(ctx.db, ctx.as('leader'), id, form(), at), { ok: false, refusal: 'cannot_manage' });
    assert.equal((await updateEvent(ctx.db, ctx.as('admin'), id, form(), at)).ok, true);
  });

  test('raising capacity promotes from the waitlist, in order', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx, { capacity: 1 });
    for (const [i, key] of ['student', 's2', 's3', 's4'].entries()) await signUp(ctx.db, ctx.as(key), id, later(i * 0.01));
    const r = await updateEvent(ctx.db, ctx.as('leader'), id, form({ capacity: '3' }), at);
    assert.deepEqual(r, { ok: true, id, promoted: [ctx.ids.s2, ctx.ids.s3] });
    assert.deepEqual((await signupsOf(ctx.db, id)).map(([, s]) => s), ['going', 'going', 'going', 'waitlist']);
  });

  test('removing the limit promotes everyone waiting', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx, { capacity: 1 });
    for (const [i, key] of ['student', 's2', 's3'].entries()) await signUp(ctx.db, ctx.as(key), id, later(i * 0.01));
    const r = await updateEvent(ctx.db, ctx.as('leader'), id, form({ capacity: '' }), at);
    assert.deepEqual(r.promoted, [ctx.ids.s2, ctx.ids.s3]);
  });

  test('capacity below the number going is refused on the capacity field', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx, { capacity: 3 });
    for (const key of ['student', 's2', 's3']) await signUp(ctx.db, ctx.as(key), id, at);
    const r = await updateEvent(ctx.db, ctx.as('leader'), id, form({ capacity: '2' }), at);
    assert.deepEqual(r, { ok: false, errors: { capacity: REFUSALS.below_going } });
    assert.equal((await ctx.db.query('select capacity from events where id = $1', [id]))[0].capacity, 3);
  });

  test('cancelled and started events can no longer be edited', async () => {
    const ctx = await setup();
    const cancelled = await makeEvent(ctx, { status: 'cancelled' });
    const started = await makeEvent(ctx, { startsAt: new Date(NOW.getTime() - HOUR) });
    assert.deepEqual(await updateEvent(ctx.db, ctx.as('admin'), cancelled, form(), at), { ok: false, refusal: 'edit_cancelled' });
    assert.deepEqual(await updateEvent(ctx.db, ctx.as('admin'), started, form(), at), { ok: false, refusal: 'edit_started' });
  });
});

describe('cancel', () => {
  test('organizer or admin; sign-ups are kept and new ones refused', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx);
    await signUp(ctx.db, ctx.as('student'), id, at);
    assert.deepEqual(await cancelEvent(ctx.db, ctx.as('student'), id, at), { ok: false, refusal: 'cannot_manage' });
    assert.deepEqual(await cancelEvent(ctx.db, ctx.as('leader'), id, at), { ok: true });
    assert.deepEqual(await cancelEvent(ctx.db, ctx.as('admin'), id, at), { ok: false, refusal: 'edit_cancelled' });
    assert.deepEqual(await signupsOf(ctx.db, id), [[ctx.ids.student, 'going']]);
    assert.deepEqual(await signUp(ctx.db, ctx.as('s2'), id, at), { ok: false, reason: 'cancelled' });
    const detail = await getEventDetail(ctx.db, id, ctx.as('student'), at);
    assert.equal(detail.status, 'cancelled');
    assert.deepEqual(detail.mine, { status: 'going', position: null });
  });
});

describe('event page data', () => {
  test('attendee names only for the organizer and admins', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx, { capacity: 1, groupId: ctx.groups.clubA });
    await signUp(ctx.db, ctx.as('student'), id, at);
    await signUp(ctx.db, ctx.as('s2'), id, later(0.01));
    const expected = { going: ['Sam Rivera'], waitlist: ['Casey Park'] };
    assert.deepEqual((await getEventDetail(ctx.db, id, ctx.as('leader'), at)).attendees, expected);
    assert.deepEqual((await getEventDetail(ctx.db, id, ctx.as('admin'), at)).attendees, expected);
    assert.equal((await getEventDetail(ctx.db, id, ctx.as('student'), at)).attendees, null);
    const other = await makeEvent(ctx, { createdBy: ctx.ids.admin });
    assert.equal((await getEventDetail(ctx.db, other, ctx.as('leader'), at)).attendees, null);
    const detail = await getEventDetail(ctx.db, id, ctx.as('student'), at);
    assert.deepEqual(detail.group, { id: ctx.groups.clubA, name: 'Consulting Club' });
    assert.equal(detail.canManage, false);
  });

  test('missing events are null', async () => {
    const ctx = await setup();
    assert.equal(await getEventDetail(ctx.db, 999999, ctx.as('admin'), at), null);
  });

  test('ids from the URL must be positive whole numbers', () => {
    for (const bad of ['0', '-1', '1.5', 'abc', '', '99999999999', ' 1', undefined]) assert.equal(parseEventId(bad), null);
    assert.equal(parseEventId('42'), 42);
  });
});

describe('category filter', () => {
  test('?category= narrows the list; null shows all', async () => {
    const ctx = await setup();
    await makeEvent(ctx, { title: 'Soccer', category: 'sports' });
    await makeEvent(ctx, { title: 'Social', category: 'social' });
    assert.deepEqual((await listUpcomingEvents(ctx.db, { now: NOW, category: 'sports' })).map((e) => e.title), ['Soccer']);
    assert.equal((await listUpcomingEvents(ctx.db, { now: NOW, category: 'career' })).length, 0);
    assert.equal((await listUpcomingEvents(ctx.db, { now: NOW, category: null })).length, 2);
  });
});

describe('refusal messages follow the writing guide', () => {
  for (const [code, message] of Object.entries(REFUSALS)) {
    test(code, () => {
      assert.match(message, /^[A-Z].*\.$/);
      assert.doesNotMatch(message, /!|\bsignups?\b/i);
    });
  }
});
