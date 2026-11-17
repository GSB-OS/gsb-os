// Announcements against a real Postgres (PGlite, in memory): who can post,
// edit and delete; validation; the daily limit; the feed's filters and
// paging; following; the home page's pick; the seed; account deletion.
import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';

import { wrapPglite } from '../../lib/db/db.ts';
import { migrate } from '../../lib/db/migrate.ts';
import { seedGroupIds, seedUserIds, seedUsersAndGroups } from '../../lib/db/seed.ts';
import { createAnnouncement, deleteAnnouncement, setFollowing, updateAnnouncement } from '../../lib/announcements/mutations.ts';
import {
  getAnnouncement, latestForHome, listAnnouncements, listGroupSummaries, isFollowing, followerCount,
} from '../../lib/announcements/queries.ts';
import { BODY_MAX, MESSAGES, TITLE_MAX, canEdit, canPost, parseId, validateAnnouncement } from '../../lib/announcements/rules.js';
import { seedAnnouncements } from '../../lib/announcements/seed.ts';

const NOW = new Date('2026-11-09T20:00:00Z');
const HOUR = 3_600_000;

let db, ids, groups, as;
beforeEach(async () => {
  db = wrapPglite(new PGlite());
  await migrate(db);
  await seedUsersAndGroups(db);
  ids = await seedUserIds(db);
  groups = await seedGroupIds(db);
  const roles = Object.fromEntries((await db.query('select id, role from users')).map((u) => [u.id, u.role]));
  as = (key) => ({ id: ids[key], role: roles[ids[key]], name: key, email: `${key}@stanford.edu` });
});
afterEach(() => db.close());

const post = (who, o = {}, opts = {}) =>
  createAnnouncement(db, as(who), { groupId: String(o.groupId ?? groups.clubA), title: o.title ?? 'Case prep night', body: o.body ?? 'Thursday at 6:00 pm.' }, { now: NOW, ...opts });

describe('rules', () => {
  test('only group leaders and admins post; the author or an admin edits', () => {
    assert.equal(canPost({ role: 'student' }), false);
    assert.equal(canPost({ role: 'group_leader' }), true);
    assert.equal(canPost({ role: 'admin' }), true);
    assert.equal(canPost(null), false);
    assert.equal(canEdit({ id: 1, role: 'group_leader' }, { authorId: 1 }), true);
    assert.equal(canEdit({ id: 2, role: 'group_leader' }, { authorId: 1 }), false);
    assert.equal(canEdit({ id: 1, role: 'student' }, { authorId: 1 }), false, 'a demoted author');
    assert.equal(canEdit({ id: 9, role: 'admin' }, { authorId: null }), true);
  });

  test('validation trims, keeps line breaks, and says how to fix each field', () => {
    const known = new Set([3]);
    assert.deepEqual(validateAnnouncement({ groupId: '3', title: '  Hike   Saturday ', body: ' Line one\r\nLine two ' }, known), {
      ok: true, value: { groupId: 3, title: 'Hike Saturday', body: 'Line one\nLine two' },
    });
    assert.deepEqual(validateAnnouncement({}, known).errors, {
      groupId: MESSAGES.groupMissing, title: MESSAGES.titleMissing, body: MESSAGES.bodyMissing,
    });
    const long = validateAnnouncement({ groupId: '4', title: 'x'.repeat(TITLE_MAX + 1), body: 'y'.repeat(BODY_MAX + 1) }, known);
    assert.deepEqual(long.errors, { groupId: MESSAGES.groupUnknown, title: MESSAGES.titleTooLong, body: MESSAGES.bodyTooLong });
  });

  test('parseId accepts only positive whole numbers', () => {
    assert.equal(parseId('42'), 42);
    for (const bad of ['0', '-1', '1.5', 'abc', '', ' ', '12345678901', undefined, 7]) assert.equal(parseId(bad), null, String(bad));
  });
});

describe('posting', () => {
  test('a student is refused; a leader posts; the database keeps it', async () => {
    assert.deepEqual(await post('student'), { ok: false, refusal: 'cannot_post' });
    const r = await post('leader');
    assert.equal(r.ok, true);
    const a = await getAnnouncement(db, r.id);
    assert.equal(a.title, 'Case prep night');
    assert.equal(a.groupName, 'Consulting Club');
    assert.equal(a.authorId, ids.leader);
    assert.equal(a.authorName, 'Jordan Lee');
    assert.equal(a.editedAt, null);
  });

  test('field errors come back instead of a save', async () => {
    const r = await post('leader', { title: '', groupId: 999999 });
    assert.deepEqual(r, { ok: false, errors: { groupId: MESSAGES.groupUnknown, title: MESSAGES.titleMissing } });
  });

  test('at most the daily limit in any 24 hours, with when to try again', async () => {
    for (let i = 0; i < 3; i++) assert.equal((await post('leader', {}, { limit: 3, now: new Date(NOW.getTime() + i * HOUR) })).ok, true);
    const refused = await post('leader', {}, { limit: 3, now: new Date(NOW.getTime() + 5 * HOUR) });
    assert.equal(refused.refusal, 'post_limit');
    assert.deepEqual(refused.retryAt, new Date(NOW.getTime() + 24 * HOUR));
    assert.equal((await post('leader', {}, { limit: 3, now: new Date(NOW.getTime() + 25 * HOUR) })).ok, true);
    // Another leader has their own count.
    assert.equal((await post('admin', {}, { limit: 3, now: new Date(NOW.getTime() + 5 * HOUR) })).ok, true);
  });
});

describe('editing and deleting', () => {
  test('the author and admins can; other leaders and students can\'t', async () => {
    const { id } = await post('leader');
    await db.query("update users set role = 'group_leader' where id = $1", [ids.s2]);
    const otherLeader = { ...as('s2'), role: 'group_leader' };
    const input = { groupId: String(groups.clubB), title: 'Moved to Friday', body: 'Friday instead.' };

    assert.deepEqual(await updateAnnouncement(db, otherLeader, id, input), { ok: false, refusal: 'cannot_edit' });
    assert.deepEqual(await updateAnnouncement(db, as('student'), id, input), { ok: false, refusal: 'cannot_edit' });
    assert.deepEqual(await updateAnnouncement(db, as('leader'), id, input, { now: new Date(NOW.getTime() + 2 * HOUR) }), { ok: true, id });
    const a = await getAnnouncement(db, id);
    assert.equal(a.groupName, 'Wine Circle');
    assert.ok(a.editedAt, 'shows as edited');

    assert.deepEqual(await deleteAnnouncement(db, otherLeader, id), { ok: false, refusal: 'cannot_edit' });
    assert.deepEqual(await deleteAnnouncement(db, as('admin'), id), { ok: true });
    assert.equal(await getAnnouncement(db, id), null);
    assert.deepEqual(await deleteAnnouncement(db, as('admin'), id), { ok: false, refusal: 'not_found' });
  });
});

describe('feed and following', () => {
  test('all groups or only followed ones, newest first, paged', async () => {
    const a = await post('leader', { groupId: groups.clubA, title: 'A' }, { now: new Date(NOW.getTime() + 1 * HOUR) });
    const b = await post('leader', { groupId: groups.clubB, title: 'B' }, { now: new Date(NOW.getTime() + 2 * HOUR) });
    const c = await post('leader', { groupId: groups.clubA, title: 'C' }, { now: new Date(NOW.getTime() + 3 * HOUR) });
    const viewer = ids.student;

    const all = await listAnnouncements(db, { viewerId: viewer });
    assert.deepEqual(all.items.map((x) => x.title), ['C', 'B', 'A']);
    assert.equal(all.olderThan, null);

    assert.deepEqual((await listAnnouncements(db, { viewerId: viewer, following: true })).items, []);
    assert.equal(await setFollowing(db, as('student'), groups.clubA, true), true);
    assert.equal(await setFollowing(db, as('student'), groups.clubA, true), true, 'following twice is fine');
    assert.deepEqual((await listAnnouncements(db, { viewerId: viewer, following: true })).items.map((x) => x.title), ['C', 'A']);

    const first = await listAnnouncements(db, { viewerId: viewer, limit: 2 });
    assert.deepEqual(first.items.map((x) => x.id), [c.id, b.id]);
    assert.equal(first.olderThan, b.id);
    const second = await listAnnouncements(db, { viewerId: viewer, limit: 2, before: first.olderThan });
    assert.deepEqual(second.items.map((x) => x.id), [a.id]);
    assert.equal(second.olderThan, null);

    assert.deepEqual((await listAnnouncements(db, { viewerId: viewer, groupId: groups.clubB })).items.map((x) => x.title), ['B']);
  });

  test('ordered by when it was posted, not by id, and paging follows that order', async () => {
    // Inserted newest first, so ids run the opposite way to time.
    const late = await post('leader', { title: 'Late' }, { now: new Date(NOW.getTime() + 3 * HOUR) });
    const early = await post('leader', { title: 'Early' }, { now: new Date(NOW.getTime() + 1 * HOUR) });
    const middle = await post('leader', { title: 'Middle' }, { now: new Date(NOW.getTime() + 2 * HOUR) });
    assert.ok(late.id < early.id);
    const first = await listAnnouncements(db, { viewerId: ids.student, limit: 2 });
    assert.deepEqual(first.items.map((x) => x.title), ['Late', 'Middle']);
    assert.equal(first.olderThan, middle.id);
    const second = await listAnnouncements(db, { viewerId: ids.student, limit: 2, before: first.olderThan });
    assert.deepEqual(second.items.map((x) => x.title), ['Early']);
  });

  test('group summaries count followers and announcements; unfollow works; unknown groups are refused', async () => {
    await post('leader', { groupId: groups.clubC });
    await setFollowing(db, as('student'), groups.clubC, true);
    await setFollowing(db, as('s2'), groups.clubC, true);
    const c = (await listGroupSummaries(db, ids.student)).find((g) => g.id === groups.clubC);
    assert.deepEqual({ followers: c.followers, announcements: c.announcements, following: c.following, slug: c.slug }, {
      followers: 2, announcements: 1, following: true, slug: 'outdoors-club',
    });
    await setFollowing(db, as('student'), groups.clubC, false);
    assert.equal(await isFollowing(db, ids.student, groups.clubC), false);
    assert.equal(await followerCount(db, groups.clubC), 1);
    assert.equal(await setFollowing(db, as('student'), 999999, true), false);
  });

  test('home shows followed groups first, or every group when the student follows none', async () => {
    await post('leader', { groupId: groups.clubA, title: 'From A' }, { now: new Date(NOW.getTime() + 1 * HOUR) });
    await post('leader', { groupId: groups.clubB, title: 'From B' }, { now: new Date(NOW.getTime() + 2 * HOUR) });
    const before = await latestForHome(db, ids.student);
    assert.equal(before.fromFollowed, false);
    assert.deepEqual(before.items.map((x) => x.title), ['From B', 'From A']);
    await setFollowing(db, as('student'), groups.clubA, true);
    const after = await latestForHome(db, ids.student);
    assert.equal(after.fromFollowed, true);
    assert.deepEqual(after.items.map((x) => x.title), ['From A']);
  });
});

describe('seed and account deletion', () => {
  test('the seed is safe to run again and leaves other posts alone', async () => {
    await post('admin', { title: 'Not from the seed' });
    await db.query("update announcements set author_id = $1 where title = 'Not from the seed'", [ids.s3]);
    assert.equal(await seedAnnouncements(db, { now: NOW }), 5);
    assert.equal(await seedAnnouncements(db, { now: NOW }), 5);
    const titles = (await listAnnouncements(db, { viewerId: ids.student, limit: 50 })).items.map((x) => x.title);
    assert.equal(titles.length, 6);
    assert.ok(titles.includes('Not from the seed'));
    assert.equal(await isFollowing(db, ids.student, groups.clubA), true);
  });

  test("deleting an account removes their follows; their announcements stay without a name", async () => {
    const { id } = await post('leader');
    await setFollowing(db, as('leader'), groups.clubA, true);
    await db.query('delete from users where id = $1', [ids.leader]);
    const a = await getAnnouncement(db, id);
    assert.equal(a.authorId, null);
    assert.equal(a.authorName, null);
    assert.equal(await followerCount(db, groups.clubA), 0);
  });
});
