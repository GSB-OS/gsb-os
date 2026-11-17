// Announcements on an in-process PGlite with every migration applied and the
// seed users and groups. Never touches .data/ or a DATABASE_URL database.
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';

import { wrapPglite, type Db } from '../../lib/db/db.ts';
import { listMigrations, migrate } from '../../lib/db/migrate.ts';
import { seedGroupIds, seedUserIds, seedUsersAndGroups } from '../../lib/db/seed.ts';
import {
  countFollowing, countRecentPosts, getAnnouncement, getGroupBySlug, latestFromFollowed, listFeed, listGroupDirectory,
} from '../../lib/announcements/queries.ts';
import {
  createAnnouncement, deleteAnnouncement, followGroup, unfollowGroup, updateAnnouncement,
} from '../../lib/announcements/mutations.ts';
import { deleteAnnouncementsDataForUser } from '../../lib/announcements/account.ts';
import { SEED_ANNOUNCEMENTS, SEED_FOLLOWS, seedAnnouncements } from '../../lib/announcements/seed.ts';
import { LIMITS } from '../../lib/announcements/rules.ts';
import type { Role } from '../../lib/types.ts';

const NOW = new Date('2026-11-12T20:00:00Z');
const MIN = 60_000;
const HOUR = 60 * MIN;

type Ctx = {
  db: Db;
  ids: Awaited<ReturnType<typeof seedUserIds>>;
  groups: Awaited<ReturnType<typeof seedGroupIds>>;
  as: (key: keyof Awaited<ReturnType<typeof seedUserIds>>) => { id: number; role: Role };
};

async function setup(): Promise<Ctx> {
  const db = wrapPglite(new PGlite());
  await migrate(db);
  await seedUsersAndGroups(db);
  const ids = await seedUserIds(db);
  const groups = await seedGroupIds(db);
  const roles = new Map((await db.query<{ id: number; role: Role }>('select id, role from users')).map((u) => [u.id, u.role]));
  return { db, ids, groups, as: (key) => ({ id: ids[key], role: roles.get(ids[key])! }) };
}

/** Inserts an announcement directly, posted `minutesAgo` before NOW. */
async function post(ctx: Ctx, o: { group?: number; author?: number | null; title?: string; pinned?: boolean; minutesAgo?: number } = {}) {
  const at = new Date(NOW.getTime() - (o.minutesAgo ?? 0) * MIN);
  const [{ id }] = await ctx.db.query<{ id: number }>(
    `insert into announcements (group_id, author_id, title, body, pinned, created_at, updated_at)
     values ($1, $2, $3, 'Body', $4, $5, $5) returning id`,
    [o.group ?? ctx.groups.clubA, o.author === undefined ? ctx.ids.leader : o.author, o.title ?? 'Test', o.pinned ?? false, at],
  );
  return id;
}

const form = (o: Record<string, unknown> = {}) => ({ title: 'Coffee chats', body: 'Monday at 9:00 am.', pinned: '', ...o });

let ctx: Ctx;
beforeEach(async () => {
  ctx = await setup();
});

describe('migration', () => {
  test('runs after the foundation and creates both tables with their keys', async () => {
    const names = listMigrations().map((m) => m.name);
    assert.ok(names.indexOf('db/migrations/announcements/001_announcements.sql') > names.indexOf('db/migrations/foundation/001_users_and_groups.sql'));
    const cols = await ctx.db.query<{ table_name: string; column_name: string }>(
      `select table_name, column_name from information_schema.columns
        where table_name in ('announcements', 'group_followers') order by table_name, ordinal_position`,
    );
    assert.deepEqual(
      cols.map((c) => `${c.table_name}.${c.column_name}`),
      [
        'announcements.id', 'announcements.group_id', 'announcements.author_id', 'announcements.title', 'announcements.body',
        'announcements.pinned', 'announcements.created_at', 'announcements.updated_at',
        'group_followers.group_id', 'group_followers.user_id', 'group_followers.created_at',
      ],
    );
    assert.deepEqual(await migrate(ctx.db), []);
  });

  test('the database enforces the length checks and one follow per student and group', async () => {
    const insert = (title: string, body: string) =>
      ctx.db.query('insert into announcements (group_id, author_id, title, body) values ($1, $2, $3, $4)', [
        ctx.groups.clubA, ctx.ids.leader, title, body,
      ]);
    await assert.rejects(insert('', 'Body'));
    await assert.rejects(insert('x'.repeat(121), 'Body'));
    await assert.rejects(insert('Title', ''));
    await assert.rejects(insert('Title', 'x'.repeat(5001)));
    await insert('x'.repeat(120), 'x'.repeat(5000));
    await ctx.db.query('insert into group_followers (group_id, user_id) values ($1, $2)', [ctx.groups.clubA, ctx.ids.student]);
    await assert.rejects(
      ctx.db.query('insert into group_followers (group_id, user_id) values ($1, $2)', [ctx.groups.clubA, ctx.ids.student]),
    );
  });

  test('deleting a group deletes its announcements and follows', async () => {
    await post(ctx);
    await followGroup(ctx.db, ctx.as('student'), ctx.groups.clubA, { now: NOW });
    await ctx.db.query('delete from groups where id = $1', [ctx.groups.clubA]);
    assert.equal((await ctx.db.query('select 1 from announcements')).length, 0);
    assert.equal((await ctx.db.query('select 1 from group_followers')).length, 0);
  });
});

describe('follow and unfollow', () => {
  test('follow, follow again, unfollow', async () => {
    const student = ctx.as('student');
    assert.deepEqual(await followGroup(ctx.db, student, ctx.groups.clubA, { now: NOW }), { ok: true });
    assert.deepEqual(await followGroup(ctx.db, student, ctx.groups.clubA, { now: NOW }), { ok: true });
    assert.equal(await countFollowing(ctx.db, student.id), 1);
    const dir = await listGroupDirectory(ctx.db, student.id);
    assert.deepEqual(
      dir.map((g) => [g.name, g.followers, g.following]),
      [['Consulting Club', 1, true], ['Outdoors Club', 0, false], ['Wine Circle', 0, false]],
    );
    assert.deepEqual(await unfollowGroup(ctx.db, student, ctx.groups.clubA), { ok: true });
    assert.deepEqual(await unfollowGroup(ctx.db, student, ctx.groups.clubA), { ok: true });
    assert.equal(await countFollowing(ctx.db, student.id), 0);
  });

  test('signed out or a missing group is refused', async () => {
    assert.deepEqual(await followGroup(ctx.db, null, ctx.groups.clubA, { now: NOW }), { ok: false, refusal: 'not_signed_in' });
    assert.deepEqual(await followGroup(ctx.db, ctx.as('student'), 99999, { now: NOW }), { ok: false, refusal: 'group_not_found' });
    assert.deepEqual(await unfollowGroup(ctx.db, null, ctx.groups.clubA), { ok: false, refusal: 'not_signed_in' });
  });
});

describe('feed', () => {
  test('following shows only followed groups, pinned first, then newest', async () => {
    const old = await post(ctx, { title: 'Old', minutesAgo: 300 });
    const newest = await post(ctx, { title: 'Newest', minutesAgo: 1 });
    const pinned = await post(ctx, { title: 'Pinned', pinned: true, minutesAgo: 1000 });
    const wine = await post(ctx, { group: ctx.groups.clubB, title: 'Wine', minutesAgo: 10 });
    const other = await post(ctx, { group: ctx.groups.clubC, title: 'Not followed', minutesAgo: 0 });
    const student = ctx.as('student');

    assert.deepEqual((await listFeed(ctx.db, student.id, { scope: 'following' })).items, []);
    await followGroup(ctx.db, student, ctx.groups.clubA, { now: NOW });
    await followGroup(ctx.db, student, ctx.groups.clubB, { now: NOW });

    const following = await listFeed(ctx.db, student.id, { scope: 'following' });
    assert.deepEqual(following.items.map((i) => i.id), [pinned, newest, wine, old]);
    assert.equal(following.hasMore, false);
    const first = following.items[0];
    assert.deepEqual(first.group, { id: ctx.groups.clubA, name: 'Consulting Club', slug: 'consulting-club' });
    assert.equal(first.pinned, true);

    const all = await listFeed(ctx.db, student.id, { scope: 'all' });
    assert.deepEqual(all.items.map((i) => i.id), [pinned, other, newest, wine, old]);

    const oneGroup = await listFeed(ctx.db, student.id, { scope: 'all', groupId: ctx.groups.clubB });
    assert.deepEqual(oneGroup.items.map((i) => i.id), [wine]);
    assert.equal((await getGroupBySlug(ctx.db, 'wine-circle'))?.id, ctx.groups.clubB);
    assert.equal(await getGroupBySlug(ctx.db, "x' or 1=1"), null);
  });

  test('Home: the 5 newest from followed groups, ignoring pins', async () => {
    const student = ctx.as('student');
    await followGroup(ctx.db, student, ctx.groups.clubA, { now: NOW });
    await post(ctx, { title: 'Pinned long ago', pinned: true, minutesAgo: 5000 });
    for (let i = 1; i <= 6; i++) await post(ctx, { title: `Post ${i}`, minutesAgo: i });
    await post(ctx, { group: ctx.groups.clubC, title: 'Not followed', minutesAgo: 0 });
    const latest = await latestFromFollowed(ctx.db, student.id);
    assert.deepEqual(latest.map((i) => i.title), ['Post 1', 'Post 2', 'Post 3', 'Post 4', 'Post 5']);
    assert.deepEqual(await latestFromFollowed(ctx.db, ctx.ids.s5), []);
  });

  test('50 per page, then Show more', async () => {
    const student = ctx.as('student');
    await followGroup(ctx.db, student, ctx.groups.clubA, { now: NOW });
    await ctx.db.query(
      `insert into announcements (group_id, author_id, title, body, created_at)
       select $1, $2, 'Post ' || n, 'Body', $3::timestamptz - n * interval '1 minute' from generate_series(1, 120) n`,
      [ctx.groups.clubA, ctx.ids.leader, NOW],
    );
    const p1 = await listFeed(ctx.db, student.id, { scope: 'following' });
    const p2 = await listFeed(ctx.db, student.id, { scope: 'following', page: 2 });
    const p3 = await listFeed(ctx.db, student.id, { scope: 'following', page: 3 });
    assert.deepEqual([p1.items.length, p2.items.length, p3.items.length], [LIMITS.pageSize, LIMITS.pageSize, 20]);
    assert.deepEqual([p1.hasMore, p2.hasMore, p3.hasMore], [true, true, false]);
    assert.equal(p1.items[0].title, 'Post 1');
    assert.equal(p2.items[0].title, 'Post 51');
    assert.equal(p3.items.at(-1)!.title, 'Post 120');
    const ids = [...p1.items, ...p2.items, ...p3.items].map((i) => i.id);
    assert.equal(new Set(ids).size, 120);
    // Out-of-range pages are clamped to the cap.
    assert.equal((await listFeed(ctx.db, student.id, { scope: 'following', page: 999 })).page, LIMITS.maxPage);
  });

  test('previews are cut at 400 characters; the page has the whole body', async () => {
    await ctx.db.query('insert into announcements (group_id, author_id, title, body) values ($1, $2, $3, $4)', [
      ctx.groups.clubA, ctx.ids.leader, 'Long', 'x'.repeat(1000),
    ]);
    const [item] = (await listFeed(ctx.db, ctx.ids.student, { scope: 'all' })).items;
    assert.equal(item.preview.length, 400);
    assert.equal((await getAnnouncement(ctx.db, item.id))?.body.length, 1000);
  });
});

describe('posting', () => {
  test('a student cannot post; a leader and an admin can', async () => {
    const input = form({ groupId: String(ctx.groups.clubA) });
    assert.deepEqual(await createAnnouncement(ctx.db, ctx.as('student'), input, { now: NOW }), { ok: false, refusal: 'cannot_post' });
    assert.deepEqual(await createAnnouncement(ctx.db, null, input, { now: NOW }), { ok: false, refusal: 'not_signed_in' });

    const byLeader = await createAnnouncement(ctx.db, ctx.as('leader'), form({ groupId: String(ctx.groups.clubA), pinned: 'on' }), { now: NOW });
    assert.equal(byLeader.ok, true);
    const byAdmin = await createAnnouncement(ctx.db, ctx.as('admin'), form({ groupId: String(ctx.groups.clubC) }), { now: NOW });
    assert.equal(byAdmin.ok, true);

    if (!byLeader.ok) return;
    const saved = await getAnnouncement(ctx.db, byLeader.id);
    assert.equal(saved?.authorId, ctx.ids.leader);
    assert.equal(saved?.authorName, 'Jordan Lee');
    assert.equal(saved?.pinned, true);
    assert.equal(saved?.group.name, 'Consulting Club');
    assert.equal(saved?.createdAt.getTime(), NOW.getTime());
  });

  test('field errors for a missing group, title or body; nothing is saved', async () => {
    const r = await createAnnouncement(ctx.db, ctx.as('leader'), { groupId: '', title: ' ', body: '' }, { now: NOW });
    assert.deepEqual(r, {
      ok: false,
      errors: { title: 'Enter a title.', body: 'Write the announcement.', groupId: 'Choose a group from the list.' },
    });
    const missingGroup = await createAnnouncement(ctx.db, ctx.as('leader'), form({ groupId: '99999' }), { now: NOW });
    assert.deepEqual(missingGroup, { ok: false, errors: { groupId: 'Choose a group from the list.' } });
    const tooLong = await createAnnouncement(ctx.db, ctx.as('leader'), form({ groupId: String(ctx.groups.clubA), title: 'x'.repeat(121) }), { now: NOW });
    assert.equal(tooLong.ok, false);
    assert.equal((await ctx.db.query('select 1 from announcements')).length, 0);
  });

  test('at most 10 a day per author, with a friendly message', async () => {
    const leader = ctx.as('leader');
    const input = form({ groupId: String(ctx.groups.clubA) });
    // Nine posts inside the last 24 hours and one just outside it.
    await post(ctx, { minutesAgo: 25 * 60 });
    for (let i = 0; i < 9; i++) await post(ctx, { minutesAgo: 23 * 60 - i });
    assert.equal((await countRecentPosts(ctx.db, leader.id, { now: NOW })).count, 9);
    assert.equal((await createAnnouncement(ctx.db, leader, input, { now: NOW })).ok, true);

    const refused = await createAnnouncement(ctx.db, leader, input, { now: NOW });
    assert.equal(refused.ok, false);
    assert.ok('limit' in refused);
    if ('limit' in refused) {
      // The oldest in the window was 23 h ago, so they can post again in 1 hour: Thu, Nov 12 · 1:00 pm Pacific.
      assert.equal(
        refused.limit,
        "You've posted 10 announcements in the last 24 hours, the most we allow. Try again after Thu, Nov 12 · 1:00 pm.",
      );
    }
    // Another author isn't affected, and the window moves on.
    assert.equal((await createAnnouncement(ctx.db, ctx.as('admin'), input, { now: NOW })).ok, true);
    assert.equal((await createAnnouncement(ctx.db, leader, input, { now: new Date(NOW.getTime() + 2 * HOUR) })).ok, true);
  });
});

describe('editing and deleting', () => {
  test('the author and an admin can edit; another leader and a student cannot', async () => {
    const id = await post(ctx, { title: 'Original' });
    const later = new Date(NOW.getTime() + HOUR);
    assert.deepEqual(await updateAnnouncement(ctx.db, ctx.as('student'), id, form(), { now: later }), { ok: false, refusal: 'cannot_manage' });
    // A second group leader who didn't write it.
    const [{ id: otherLeader }] = await ctx.db.query<{ id: number }>(
      "update users set role = 'group_leader' where id = $1 returning id",
      [ctx.ids.s2],
    );
    assert.deepEqual(
      await updateAnnouncement(ctx.db, { id: otherLeader, role: 'group_leader' }, id, form(), { now: later }),
      { ok: false, refusal: 'cannot_manage' },
    );
    assert.deepEqual(await updateAnnouncement(ctx.db, ctx.as('leader'), id, form({ title: 'By author', pinned: 'on' }), { now: later }), { ok: true, id });
    assert.deepEqual(await updateAnnouncement(ctx.db, ctx.as('admin'), id, form({ title: 'By admin' }), { now: later }), { ok: true, id });
    const saved = await getAnnouncement(ctx.db, id);
    assert.equal(saved?.title, 'By admin');
    assert.equal(saved?.pinned, false);
    assert.equal(saved?.updatedAt.getTime(), later.getTime());
    assert.equal(saved?.authorId, ctx.ids.leader);

    assert.deepEqual(await updateAnnouncement(ctx.db, ctx.as('leader'), id, form({ body: '' }), { now: later }), {
      ok: false,
      errors: { body: 'Write the announcement.' },
    });
    assert.deepEqual(await updateAnnouncement(ctx.db, ctx.as('admin'), 99999, form(), { now: later }), { ok: false, refusal: 'not_found' });
  });

  test('the author deletes, an admin removes, a student cannot', async () => {
    const a = await post(ctx, { title: 'Mine' });
    const b = await post(ctx, { title: 'Someone else' });
    assert.deepEqual(await deleteAnnouncement(ctx.db, ctx.as('student'), a), { ok: false, refusal: 'cannot_manage' });
    assert.deepEqual(await deleteAnnouncement(ctx.db, null, a), { ok: false, refusal: 'not_signed_in' });
    assert.deepEqual(await deleteAnnouncement(ctx.db, ctx.as('leader'), a), { ok: true, title: 'Mine', byAuthor: true });
    assert.deepEqual(await deleteAnnouncement(ctx.db, ctx.as('admin'), b), { ok: true, title: 'Someone else', byAuthor: false });
    assert.deepEqual(await deleteAnnouncement(ctx.db, ctx.as('admin'), a), { ok: false, refusal: 'not_found' });
    assert.equal(await getAnnouncement(ctx.db, a), null);
  });
});

describe('account deletion', () => {
  test("removes the student's follows and keeps their announcements with no author", async () => {
    const leader = ctx.as('leader');
    await followGroup(ctx.db, leader, ctx.groups.clubA, { now: NOW });
    await followGroup(ctx.db, leader, ctx.groups.clubB, { now: NOW });
    await followGroup(ctx.db, ctx.as('student'), ctx.groups.clubA, { now: NOW });
    const id = await post(ctx, { author: leader.id });

    const result = await ctx.db.transaction(async (tx) => {
      const r = await deleteAnnouncementsDataForUser(tx, leader.id);
      await tx.query('delete from users where id = $1', [leader.id]);
      return r;
    });
    assert.deepEqual(result, { follows: 2, announcementsKept: 1 });
    assert.equal(await countFollowing(ctx.db, leader.id), 0);
    assert.equal(await countFollowing(ctx.db, ctx.ids.student), 1);
    const kept = await getAnnouncement(ctx.db, id);
    assert.equal(kept?.authorId, null);
    assert.equal(kept?.authorName, null);
    // Now admin-only.
    assert.equal((await deleteAnnouncement(ctx.db, ctx.as('admin'), id)).ok, true);
  });

  test('a failed account deletion leaves the follows in place', async () => {
    await followGroup(ctx.db, ctx.as('student'), ctx.groups.clubA, { now: NOW });
    await assert.rejects(
      ctx.db.transaction(async (tx) => {
        await deleteAnnouncementsDataForUser(tx, ctx.ids.student);
        throw new Error('deletion failed');
      }),
    );
    assert.equal(await countFollowing(ctx.db, ctx.ids.student), 1);
  });
});

describe('seed', () => {
  test('adds the follows and announcements, and can run again', async () => {
    await seedAnnouncements(ctx.db, { now: NOW });
    await seedAnnouncements(ctx.db, { now: NOW });
    assert.equal((await ctx.db.query('select 1 from announcements')).length, SEED_ANNOUNCEMENTS.length);
    assert.equal((await ctx.db.query('select 1 from group_followers')).length, SEED_FOLLOWS.length);
    const feed = await listFeed(ctx.db, ctx.ids.student, { scope: 'following' });
    assert.ok(feed.items.length > 0);
    assert.ok(feed.items.every((i) => i.group.slug !== 'outdoors-club'));
    assert.equal(feed.items[0].pinned, true);
  });
});
