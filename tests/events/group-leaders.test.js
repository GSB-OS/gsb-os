// Issue #56: a group leader can only post or edit events for the groups they
// lead (group_leaders, foundation migration 004). Admins can use any group.
// Against a real Postgres in memory (PGlite). The seed leader leads the
// Consulting Club (clubA) and the Wine Circle (clubB), not the Outdoors Club
// (clubC).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { setup, makeEvent, form, NOW } from './helpers.js';
import { createEvent, GROUP_ERRORS, updateEvent } from '../../lib/events/mutations.ts';
import { hostGroupHelp, listHostGroups } from '../../lib/events/queries.ts';
import { seedUsersAndGroups } from '../../lib/db/seed.ts';
import { leadsGroup, listGroupsLedBy } from '../../lib/db/directory.ts';

const at = { now: NOW };
const groupOf = async (ctx, id) => (await ctx.db.query('select group_id from events where id = $1', [id]))[0].group_id;
const eventCount = async (ctx) => (await ctx.db.query('select count(*)::int as n from events'))[0].n;

describe('group_leaders table and seed', () => {
  test('the seed leader leads the Consulting Club and the Wine Circle, and reseeding adds nothing', async () => {
    const ctx = await setup();
    await seedUsersAndGroups(ctx.db);
    const led = await listGroupsLedBy(ctx.db, ctx.ids.leader);
    assert.deepEqual(led.map((g) => g.name), ['Consulting Club', 'Wine Circle']);
    assert.equal(await leadsGroup(ctx.db, ctx.ids.leader, ctx.groups.clubC), false);
    assert.deepEqual(await listGroupsLedBy(ctx.db, ctx.ids.student), []);
    assert.equal((await ctx.db.query('select count(*)::int as n from group_leaders'))[0].n, 2);
    await ctx.db.close();
  });

  test('one row per leader and group; deleting the user or the group deletes the rows', async () => {
    const ctx = await setup();
    await assert.rejects(
      ctx.db.query('insert into group_leaders (group_id, user_id) values ($1, $2)', [ctx.groups.clubA, ctx.ids.leader]),
    );
    await ctx.db.query('insert into group_leaders (group_id, user_id) values ($1, $2)', [ctx.groups.clubC, ctx.ids.s2]);
    await ctx.db.query('delete from groups where id = $1', [ctx.groups.clubA]);
    assert.deepEqual((await listGroupsLedBy(ctx.db, ctx.ids.leader)).map((g) => g.name), ['Wine Circle']);
    await ctx.db.query('delete from users where id = $1', [ctx.ids.leader]);
    const left = await ctx.db.query('select group_id, user_id from group_leaders');
    assert.deepEqual(left, [{ group_id: ctx.groups.clubC, user_id: ctx.ids.s2 }]);
    await ctx.db.close();
  });
});

describe('create: host group', () => {
  test('a leader can post for a group they lead, or for none', async () => {
    const ctx = await setup();
    for (const groupId of [String(ctx.groups.clubA), String(ctx.groups.clubB), '']) {
      const r = await createEvent(ctx.db, ctx.as('leader'), form({ groupId }), at);
      assert.equal(r.ok, true, groupId);
      assert.equal(await groupOf(ctx, r.id), groupId === '' ? null : Number(groupId));
    }
    await ctx.db.close();
  });

  test("a leader can't post as a group they don't lead", async () => {
    const ctx = await setup();
    const r = await createEvent(ctx.db, ctx.as('leader'), form({ groupId: String(ctx.groups.clubC) }), at);
    assert.deepEqual(r, { ok: false, errors: { groupId: GROUP_ERRORS.not_leader } });
    assert.equal(await eventCount(ctx), 0);
    await ctx.db.close();
  });

  test('a leader who leads no groups can only post without a host group', async () => {
    const ctx = await setup();
    await ctx.db.query('delete from group_leaders where user_id = $1', [ctx.ids.leader]);
    const refused = await createEvent(ctx.db, ctx.as('leader'), form({ groupId: String(ctx.groups.clubA) }), at);
    assert.deepEqual(refused, { ok: false, errors: { groupId: GROUP_ERRORS.not_leader } });
    assert.equal((await createEvent(ctx.db, ctx.as('leader'), form({ groupId: '' }), at)).ok, true);
    await ctx.db.close();
  });

  test('an admin can post for any group without leading it', async () => {
    const ctx = await setup();
    const r = await createEvent(ctx.db, ctx.as('admin'), form({ groupId: String(ctx.groups.clubC) }), at);
    assert.equal(r.ok, true);
    assert.equal(await groupOf(ctx, r.id), ctx.groups.clubC);
    await ctx.db.close();
  });

  test('a group that does not exist is still "choose from the list", for leaders and admins', async () => {
    const ctx = await setup();
    for (const key of ['leader', 'admin']) {
      const r = await createEvent(ctx.db, ctx.as(key), form({ groupId: '424242' }), at);
      assert.deepEqual(r, { ok: false, errors: { groupId: GROUP_ERRORS.missing } });
    }
    await ctx.db.close();
  });
});

describe('edit: host group', () => {
  test('a leader can move their event to another group they lead, but not to one they don\'t', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx, { groupId: ctx.groups.clubA });
    assert.equal((await updateEvent(ctx.db, ctx.as('leader'), id, form({ groupId: String(ctx.groups.clubB) }), at)).ok, true);
    assert.equal(await groupOf(ctx, id), ctx.groups.clubB);
    const refused = await updateEvent(ctx.db, ctx.as('leader'), id, form({ title: 'Moved', groupId: String(ctx.groups.clubC) }), at);
    assert.deepEqual(refused, { ok: false, errors: { groupId: GROUP_ERRORS.not_leader } });
    const [row] = await ctx.db.query('select title, group_id from events where id = $1', [id]);
    assert.deepEqual(row, { title: 'Case practice', group_id: ctx.groups.clubB });
    await ctx.db.close();
  });

  test("a leader can keep their event's current group even if they don't lead it", async () => {
    const ctx = await setup();
    // An admin set the Outdoors Club as host of the leader's event.
    const id = await makeEvent(ctx, { groupId: ctx.groups.clubC });
    const kept = await updateEvent(ctx.db, ctx.as('leader'), id, form({ title: 'Renamed', groupId: String(ctx.groups.clubC) }), at);
    assert.equal(kept.ok, true);
    assert.equal(await groupOf(ctx, id), ctx.groups.clubC);
    await ctx.db.close();
  });

  test('an admin can move any event to any group', async () => {
    const ctx = await setup();
    const id = await makeEvent(ctx, { groupId: ctx.groups.clubA });
    assert.equal((await updateEvent(ctx.db, ctx.as('admin'), id, form({ groupId: String(ctx.groups.clubC) }), at)).ok, true);
    assert.equal(await groupOf(ctx, id), ctx.groups.clubC);
    await ctx.db.close();
  });
});

describe('the form only lists the groups the viewer can use', () => {
  test('leaders see the groups they lead; admins see every group', async () => {
    const ctx = await setup();
    const names = (groups) => groups.map((g) => g.name);
    assert.deepEqual(names(await listHostGroups(ctx.db, ctx.as('leader'))), ['Consulting Club', 'Wine Circle']);
    assert.deepEqual(names(await listHostGroups(ctx.db, ctx.as('admin'))), ['Consulting Club', 'Outdoors Club', 'Wine Circle']);
    assert.deepEqual(await listHostGroups(ctx.db, ctx.as('student')), []);
    await ctx.db.close();
  });

  test("on edit, the event's current group stays in a leader's list", async () => {
    const ctx = await setup();
    const names = (groups) => groups.map((g) => g.name);
    assert.deepEqual(
      names(await listHostGroups(ctx.db, ctx.as('leader'), { current: ctx.groups.clubC })),
      ['Consulting Club', 'Outdoors Club', 'Wine Circle'],
    );
    assert.deepEqual(
      names(await listHostGroups(ctx.db, ctx.as('leader'), { current: ctx.groups.clubA })),
      ['Consulting Club', 'Wine Circle'],
    );
    await ctx.db.close();
  });

  test('help text for leaders, none for admins', () => {
    assert.equal(hostGroupHelp({ role: 'admin' }, []), undefined);
    assert.equal(hostGroupHelp({ role: 'group_leader' }, [{ id: 1, name: 'Wine Circle' }]), 'Only groups you lead are listed.');
    assert.match(hostGroupHelp({ role: 'group_leader' }, []), /^You don't lead any groups yet/);
  });

  test('field errors follow the writing guide', () => {
    for (const message of Object.values(GROUP_ERRORS)) {
      assert.match(message, /^[A-Z].*\.$/);
      assert.doesNotMatch(message, /!/);
    }
  });
});
