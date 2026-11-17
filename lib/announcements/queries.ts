// Read queries for Announcements and the home dashboard. Every function takes
// the database first, so tests can pass an in-memory PGlite.
//
// The feed joins groups and users in one query, so a page of 50 costs one
// round trip. It reads the group's name and slug and the author's name only,
// never an email or anything else about a user.

import type { Db } from './foundation.ts';
import { DAY_MS, LIMITS } from './rules.ts';

export type FeedScope = 'following' | 'all';

export type FeedItem = {
  id: number;
  title: string;
  /** The first 400 characters of the body. The announcement page shows all of it. */
  preview: string;
  pinned: boolean;
  createdAt: Date;
  group: { id: number; name: string; slug: string };
};

export type FeedPage = { items: FeedItem[]; page: number; hasMore: boolean };

type FeedRow = {
  id: number;
  title: string;
  preview: string;
  pinned: boolean;
  created_at: Date | string;
  group_id: number;
  group_name: string;
  group_slug: string;
};

const toFeedItem = (r: FeedRow): FeedItem => ({
  id: r.id,
  title: r.title,
  preview: r.preview,
  pinned: r.pinned,
  createdAt: new Date(r.created_at),
  group: { id: r.group_id, name: r.group_name, slug: r.group_slug },
});

/**
 * One page of the feed, pinned announcements first, then newest first.
 * - 'following': only groups the viewer follows.
 * - 'all': every group.
 * `groupId` narrows either scope to one group.
 */
export async function listFeed(
  db: Db,
  viewerId: number,
  {
    scope,
    groupId = null,
    page = 1,
    pageSize = LIMITS.pageSize,
  }: { scope: FeedScope; groupId?: number | null; page?: number; pageSize?: number },
): Promise<FeedPage> {
  const p = Math.max(1, Math.min(page, LIMITS.maxPage));
  const rows = await db.query<FeedRow>(
    `select a.id, a.title, left(a.body, 400) as preview, a.pinned, a.created_at,
            g.id as group_id, g.name as group_name, g.slug as group_slug
       from announcements a
       join groups g on g.id = a.group_id
      where ($2::text = 'all'
             or exists (select 1 from group_followers f where f.group_id = a.group_id and f.user_id = $1))
        and ($3::int is null or a.group_id = $3)
      order by a.pinned desc, a.created_at desc, a.id desc
      limit $4 offset $5`,
    [viewerId, scope, groupId, pageSize + 1, (p - 1) * pageSize],
  );
  return { items: rows.slice(0, pageSize).map(toFeedItem), page: p, hasMore: rows.length > pageSize };
}

/**
 * The newest announcements from groups the viewer follows, for Home. Newest
 * first with no pinning (that's for the feed), at most `limit`.
 */
export async function latestFromFollowed(db: Db, viewerId: number, { limit = 5 }: { limit?: number } = {}): Promise<FeedItem[]> {
  const rows = await db.query<FeedRow>(
    `select a.id, a.title, left(a.body, 400) as preview, a.pinned, a.created_at,
            g.id as group_id, g.name as group_name, g.slug as group_slug
       from group_followers f
       join announcements a on a.group_id = f.group_id
       join groups g on g.id = a.group_id
      where f.user_id = $1
      order by a.created_at desc, a.id desc
      limit $2`,
    [viewerId, Math.max(1, Math.min(limit, LIMITS.pageSize))],
  );
  return rows.map(toFeedItem);
}

export type Announcement = {
  id: number;
  title: string;
  body: string;
  pinned: boolean;
  createdAt: Date;
  updatedAt: Date;
  authorId: number | null;
  /** The author's display name, or null if they deleted their account. */
  authorName: string | null;
  group: { id: number; name: string; slug: string };
};

/** One announcement in full, or null if it doesn't exist. */
export async function getAnnouncement(db: Db, id: number): Promise<Announcement | null> {
  const [r] = await db.query<{
    id: number;
    title: string;
    body: string;
    pinned: boolean;
    created_at: Date | string;
    updated_at: Date | string;
    author_id: number | null;
    author_name: string | null;
    group_id: number;
    group_name: string;
    group_slug: string;
  }>(
    `select a.id, a.title, a.body, a.pinned, a.created_at, a.updated_at, a.author_id, u.name as author_name,
            g.id as group_id, g.name as group_name, g.slug as group_slug
       from announcements a
       join groups g on g.id = a.group_id
       left join users u on u.id = a.author_id
      where a.id = $1`,
    [id],
  );
  if (!r) return null;
  return {
    id: r.id,
    title: r.title,
    body: r.body,
    pinned: r.pinned,
    createdAt: new Date(r.created_at),
    updatedAt: new Date(r.updated_at),
    authorId: r.author_id,
    authorName: r.author_name,
    group: { id: r.group_id, name: r.group_name, slug: r.group_slug },
  };
}

export type DirectoryGroup = { id: number; name: string; slug: string; followers: number; following: boolean };

/** Every group, by name, with its follower count and whether the viewer follows it. */
export async function listGroupDirectory(db: Db, viewerId: number): Promise<DirectoryGroup[]> {
  return db.query<DirectoryGroup>(
    `select g.id, g.name, g.slug,
            count(f.user_id)::int as followers,
            coalesce(bool_or(f.user_id = $1), false) as following
       from groups g
       left join group_followers f on f.group_id = g.id
      group by g.id
      order by g.name, g.id`,
    [viewerId],
  );
}

/** A group by its slug (for ?group=), or null. */
export async function getGroupBySlug(db: Db, slug: string): Promise<{ id: number; name: string; slug: string } | null> {
  if (!/^[a-z0-9-]{1,100}$/.test(slug)) return null;
  const [row] = await db.query<{ id: number; name: string; slug: string }>(
    'select id, name, slug from groups where slug = $1',
    [slug],
  );
  return row ?? null;
}

/** How many groups the viewer follows. The dashboard uses it to pick the empty state. */
export async function countFollowing(db: Db, viewerId: number): Promise<number> {
  const [{ n }] = await db.query<{ n: number }>('select count(*)::int as n from group_followers where user_id = $1', [
    viewerId,
  ]);
  return n;
}

/**
 * The author's announcements in the 24 hours before `now`, and when the oldest
 * of them was posted, for postingLimitProblem() in rules.ts.
 */
export async function countRecentPosts(db: Db, authorId: number, { now }: { now: Date }): Promise<{ count: number; oldest: Date | null }> {
  const [r] = await db.query<{ count: number; oldest: Date | string | null }>(
    `select count(*)::int as count, min(created_at) as oldest
       from announcements where author_id = $1 and created_at > $2`,
    [authorId, new Date(now.getTime() - DAY_MS)],
  );
  return { count: r.count, oldest: r.oldest === null ? null : new Date(r.oldest) };
}
