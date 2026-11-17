// SA-16 (#56): a group leader hosts events only under groups they lead
// (lib/events/group-leaders.ts, migration 004), and only admins assign them.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { form, setup, NOW } from './helpers.js';
import { createEvent, updateEvent } from '../../lib/events/mutations.ts';
import {
  LEADER_MESSAGES,
  addGroupLeader,
  hostGroupsFor,
  leaderCandidates,
  leadsGroup,
  listLeaderships,
  mayHostAs,
  removeGroupLeader,
} from '../../lib/events/group-leaders.ts';
import { seedEvents } from '../../lib/events/seed.ts';

const at = { now: NOW };
const lead = (ctx, group, who = 'leader') =>
  addGroupLeader(ctx.db, ctx.as('admin'), { groupId: ctx.groups[group], userId: ctx.ids[who] });
const asGroup = (ctx, group) => form({ groupId: String(ctx.groups[group]) });

describe('creating under a group', () => {
  test('a leader who leads no group can only post with no host group', async () => {
    const ctx = await setup();
    const refused = await createEvent(ctx.db, ctx.as('leader'), asGroup(ctx, 'clubA'), at);
    assert.deepEqual(refused, { ok: false, errors: { groupId: LEADER_MESSAGES.not_your_group } });
    assert.equal((await createEvent(ctx.db, ctx.as('leader'), form({ groupId: '' }), at)).ok, true);
  });

  test('once an admin adds them, they can post under that group and no other', async () => {
    const ctx = await setup();
    assert.deepEqual(await lead(ctx, 'clubA'), { ok: true });
    assert.equal((await createEvent(ctx.db, ctx.as('leader'), asGroup(ctx, 'clubA'), at)).ok, true);
    const other = await createEvent(ctx.db, ctx.as('leader'), asGroup(ctx, 'clubB'), at);
    assert.equal(other.errors?.groupId, LEADER_MESSAGES.not_your_group);
  });

  test('admins can post under any group', async () => {
    const ctx = await setup();
    for (const g of ['clubA', 'clubB']) assert.equal((await createEvent(ctx.db, ctx.as('admin'), asGroup(ctx, g), at)).ok, true);
  });

  test('the group error comes with the other field errors, not instead of them', async () => {
    const ctx = await setup();
    const r = await createEvent(ctx.db, ctx.as('leader'), form({ title: 'ab', groupId: String(ctx.groups.clubA) }), at);
    assert.ok(r.errors?.title);
    assert.equal(r.errors?.groupId, LEADER_MESSAGES.not_your_group);
  });
});

describe('editing', () => {
  test('a leader can keep an event’s group after they stop leading it, but not move it to another group', async () => {
    const ctx = await setup();
    await lead(ctx, 'clubA');
    const { id } = await createEvent(ctx.db, ctx.as('leader'), asGroup(ctx, 'clubA'), at);
    await removeGroupLeader(ctx.db, ctx.as('admin'), { groupId: ctx.groups.clubA, userId: ctx.ids.leader });
    const keep = await updateEvent(ctx.db, ctx.as('leader'), id, { ...asGroup(ctx, 'clubA'), title: 'New title' }, at);
    assert.equal(keep.ok, true);
    const move = await updateEvent(ctx.db, ctx.as('leader'), id, asGroup(ctx, 'clubB'), at);
    assert.equal(move.errors?.groupId, LEADER_MESSAGES.not_your_group);
    const [row] = await ctx.db.query('select title, group_id from events where id = $1', [id]);
    assert.deepEqual(row, { title: 'New title', group_id: ctx.groups.clubA });
  });

  test('admins can move any event to any group', async () => {
    const ctx = await setup();
    await lead(ctx, 'clubA');
    const { id } = await createEvent(ctx.db, ctx.as('leader'), asGroup(ctx, 'clubA'), at);
    assert.equal((await updateEvent(ctx.db, ctx.as('admin'), id, asGroup(ctx, 'clubB'), at)).ok, true);
  });
});

describe('the group picker', () => {
  test('admins see every group, leaders their own (plus the event’s current one), students none', async () => {
    const ctx = await setup();
    await lead(ctx, 'clubA');
    const names = async (viewer, o) => (await hostGroupsFor(ctx.db, viewer, o)).map((g) => g.id);
    assert.equal((await names(ctx.as('admin'))).length, Object.keys(ctx.groups).length);
    assert.deepEqual(await names(ctx.as('leader')), [ctx.groups.clubA]);
    assert.deepEqual(
      new Set(await names(ctx.as('leader'), { keep: ctx.groups.clubB })),
      new Set([ctx.groups.clubA, ctx.groups.clubB]),
    );
    assert.deepEqual(await names(ctx.as('student')), []);
    assert.deepEqual(await names(null), []);
  });

  test('mayHostAs: no group is always fine; keeping the current group is fine', async () => {
    const ctx = await setup();
    assert.equal(await mayHostAs(ctx.db, ctx.as('leader'), null), true);
    assert.equal(await mayHostAs(ctx.db, ctx.as('leader'), ctx.groups.clubB, { currentGroupId: ctx.groups.clubB }), true);
    assert.equal(await mayHostAs(ctx.db, ctx.as('leader'), ctx.groups.clubB), false);
    assert.equal(await mayHostAs(ctx.db, null, ctx.groups.clubB), false);
  });
});

describe('assigning leaders (admins only)', () => {
  test('students and group leaders are refused', async () => {
    const ctx = await setup();
    for (const who of ['student', 'leader']) {
      const ids = { groupId: ctx.groups.clubA, userId: ctx.ids.leader };
      assert.deepEqual(await addGroupLeader(ctx.db, ctx.as(who), ids), { ok: false, refusal: 'cannot_assign' });
      assert.deepEqual(await removeGroupLeader(ctx.db, ctx.as(who), ids), { ok: false, refusal: 'cannot_assign' });
    }
    assert.deepEqual(await addGroupLeader(ctx.db, null, { groupId: ctx.groups.clubA, userId: ctx.ids.leader }), {
      ok: false, refusal: 'cannot_assign',
    });
    assert.equal(await leadsGroup(ctx.db, ctx.ids.leader, ctx.groups.clubA), false);
  });

  test('only people with the group leader role, and only groups that exist', async () => {
    const ctx = await setup();
    assert.deepEqual(await lead(ctx, 'clubA', 'student'), { ok: false, refusal: 'not_a_leader' });
    assert.deepEqual(await lead(ctx, 'clubA', 'admin'), { ok: false, refusal: 'not_a_leader' });
    assert.deepEqual(await addGroupLeader(ctx.db, ctx.as('admin'), { groupId: 424242, userId: ctx.ids.leader }), {
      ok: false, refusal: 'group_not_found',
    });
    assert.deepEqual(await addGroupLeader(ctx.db, ctx.as('admin'), { groupId: ctx.groups.clubA, userId: 424242 }), {
      ok: false, refusal: 'not_a_leader',
    });
  });

  test('adding twice is fine; removing takes them off', async () => {
    const ctx = await setup();
    await lead(ctx, 'clubA');
    assert.deepEqual(await lead(ctx, 'clubA'), { ok: true });
    const [{ n }] = await ctx.db.query('select count(*)::int as n from group_leaders');
    assert.equal(n, 1);
    await removeGroupLeader(ctx.db, ctx.as('admin'), { groupId: ctx.groups.clubA, userId: ctx.ids.leader });
    assert.equal(await leadsGroup(ctx.db, ctx.ids.leader, ctx.groups.clubA), false);
  });

  test('the admin page lists each group with its leaders by name, and the people who can be added', async () => {
    const ctx = await setup();
    await lead(ctx, 'clubA');
    const byGroup = Object.fromEntries((await listLeaderships(ctx.db)).map((l) => [l.group.id, l.leaders.map((u) => u.id)]));
    assert.deepEqual(byGroup[ctx.groups.clubA], [ctx.ids.leader]);
    assert.deepEqual(byGroup[ctx.groups.clubB], []);
    const candidates = await leaderCandidates(ctx.db);
    assert.ok(candidates.some((u) => u.id === ctx.ids.leader));
    assert.ok(candidates.every((u) => Object.keys(u).sort().join() === 'id,name'), 'names only, never emails');
    assert.ok(!candidates.some((u) => u.id === ctx.ids.student || u.id === ctx.ids.admin));
  });

  test('deleting an account or a group deletes its rows', async () => {
    const ctx = await setup();
    await lead(ctx, 'clubA');
    await lead(ctx, 'clubB');
    await ctx.db.query('delete from groups where id = $1', [ctx.groups.clubB]);
    assert.equal((await ctx.db.query('select * from group_leaders')).length, 1);
    await ctx.db.query('delete from users where id = $1', [ctx.ids.leader]);
    assert.equal((await ctx.db.query('select * from group_leaders')).length, 0);
  });
});

describe('the seed', () => {
  test('the test leader leads both seeded groups, so the sample events still work', async () => {
    const ctx = await setup();
    await seedEvents(ctx.db, { now: NOW });
    assert.equal(await leadsGroup(ctx.db, ctx.ids.leader, ctx.groups.clubA), true);
    assert.equal(await leadsGroup(ctx.db, ctx.ids.leader, ctx.groups.clubB), true);
    await seedEvents(ctx.db, { now: NOW }); // again: no duplicates
    assert.equal((await ctx.db.query('select * from group_leaders')).length, 2);
  });
});
