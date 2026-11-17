// Reading announcements and follows. Every list is capped (PAGE_SIZE) and
// newest first by when it was posted. Older pages start after a given
// announcement (keyset paging), so a page never loads the whole table.

import { getUserNames, listGroupsWithSlugs, type Db, type GroupWithSlug } from './foundation.ts';
import { PAGE_SIZE } from './rules.js';

export type Announcement = {
  id: number;
  groupId: number;
  groupName: string;
  groupSlug: string;
  authorId: number | null;
  /** Null when the author's account was deleted. */
  authorName: string | null;
  title: string;
  body: string;
  createdAt: Date;
  /** Set only when it was edited after posting. */
  editedAt: Date | null;
};

export type Page = { items: Announcement[]; olderThan: number | null };

type Row = {
  id: number;
  group_id: number;
  group_name: string;
  group_slug: string;
  author_id: number | null;
  title: string;
  body: string;
  created_at: Date | string;
  updated_at: Date | string;
};

const SELECT = `
  select a.id, a.group_id, g.name as group_name, g.slug as group_slug, a.author_id,
         a.title, a.body, a.created_at, a.updated_at
    from announcements a
    join groups g on g.id = a.group_id`;

async function withAuthors(db: Db, rows: Row[]): Promise<Announcement[]> {
  const ids = rows.map((r) => r.author_id).filter((id): id is number => id !== null);
  const names = await getUserNames(db, ids);
  return rows.map((r) => {
    const createdAt = new Date(r.created_at);
    const updatedAt = new Date(r.updated_at);
    return {
      id: r.id,
      groupId: r.group_id,
      groupName: r.group_name,
      groupSlug: r.group_slug,
      authorId: r.author_id,
      authorName: r.author_id === null ? null : (names.get(r.author_id) ?? null),
      title: r.title,
      body: r.body,
      createdAt,
      // A minute of slack, so a typo fixed right away doesn't say "edited".
      editedAt: updatedAt.getTime() - createdAt.getTime() > 60_000 ? updatedAt : null,
    };
  });
}

/**
 * The feed: all groups, only the groups `viewerId` follows, or one group.
 * `before` is an id from a previous page's olderThan: the page starts after it.
 */
export async function listAnnouncements(
  db: Db,
  {
    viewerId,
    following = false,
    groupId = null,
    before = null,
    limit = PAGE_SIZE,
  }: { viewerId: number; following?: boolean; groupId?: number | null; before?: number | null; limit?: number },
): Promise<Page> {
  const rows = await db.query<Row>(
    `${SELECT}
      where ($1::boolean is false or a.group_id in (select group_id from group_follows where user_id = $2))
        and ($3::int is null or a.group_id = $3)
        and ($4::int is null or (a.created_at, a.id) < (select b.created_at, b.id from announcements b where b.id = $4))
      order by a.created_at desc, a.id desc
      limit $5`,
    [following, viewerId, groupId, before, limit + 1],
  );
  const more = rows.length > limit;
  const items = await withAuthors(db, rows.slice(0, limit));
  return { items, olderThan: more ? items[items.length - 1].id : null };
}

/**
 * For the home dashboard: the newest few from groups the student follows,
 * or from every group if they don't follow any yet.
 */
export async function latestForHome(db: Db, viewerId: number, limit = 3): Promise<{ items: Announcement[]; fromFollowed: boolean }> {
  const followed = await listAnnouncements(db, { viewerId, following: true, limit });
  if (followed.items.length > 0) return { items: followed.items, fromFollowed: true };
  return { items: (await listAnnouncements(db, { viewerId, limit })).items, fromFollowed: false };
}

export async function getAnnouncement(db: Db, id: number): Promise<Announcement | null> {
  const rows = await db.query<Row>(`${SELECT} where a.id = $1`, [id]);
  return (await withAuthors(db, rows))[0] ?? null;
}

export type GroupSummary = GroupWithSlug & { followers: number; announcements: number; following: boolean };

/** Every group, with follower and announcement counts and whether the viewer follows it. */
export async function listGroupSummaries(db: Db, viewerId: number): Promise<GroupSummary[]> {
  const groups = await listGroupsWithSlugs(db);
  const counts = await db.query<{ group_id: number; followers: number; announcements: number; following: boolean }>(
    `select g.id as group_id,
            (select count(*)::int from group_follows f where f.group_id = g.id) as followers,
            (select count(*)::int from announcements a where a.group_id = g.id) as announcements,
            exists (select 1 from group_follows f where f.group_id = g.id and f.user_id = $1) as following
       from groups g`,
    [viewerId],
  );
  const byId = new Map(counts.map((c) => [c.group_id, c]));
  return groups.map((g) => ({
    ...g,
    followers: byId.get(g.id)?.followers ?? 0,
    announcements: byId.get(g.id)?.announcements ?? 0,
    following: byId.get(g.id)?.following ?? false,
  }));
}

export async function isFollowing(db: Db, viewerId: number, groupId: number): Promise<boolean> {
  return (await db.query('select 1 from group_follows where user_id = $1 and group_id = $2', [viewerId, groupId])).length > 0;
}

export async function followerCount(db: Db, groupId: number): Promise<number> {
  const [{ n }] = await db.query<{ n: number }>('select count(*)::int as n from group_follows where group_id = $1', [groupId]);
  return n;
}
