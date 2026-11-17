// The /announcements page, with the feed and the groups directory.
//
// By default the feed shows announcements from groups you follow. ?view=all
// shows every group's, and ?group=<slug> shows one group's. Each page holds
// 50, pinned first, then newest, and ?page=2 and on go further back.
//
// For signed-in students only. Copy follows design-system/voice-and-writing.md.

import type { Metadata } from 'next';
import Link from 'next/link';
import { Megaphone } from 'lucide-react';
import { getDb, requireUser } from '@/lib/announcements/foundation.ts';
import {
  getGroupBySlug,
  listFeed,
  listGroupDirectory,
  type DirectoryGroup,
  type FeedPage,
  type FeedScope,
} from '@/lib/announcements/queries.ts';
import { LIMITS, canPost, parsePage } from '@/lib/announcements/rules.ts';
import { noticeFor } from '@/lib/announcements/notices.ts';
import { AnnouncementCard } from '@/components/announcements/AnnouncementCard.tsx';
import { GroupDirectory } from '@/components/announcements/GroupDirectory.tsx';
import { Alert, EmptyState, NoticeAlert, PageHeader } from '@/components/announcements/ui.tsx';

export const metadata: Metadata = { title: 'Announcements' };

// Rendered per request, since it depends on who's signed in and what they follow.
export const dynamic = 'force-dynamic';

type Search = Record<string, string | string[] | undefined>;
type Group = { id: number; name: string; slug: string };

const FOLLOW_NOTICES = new Set(['followed', 'unfollowed', 'follow_failed', 'group_not_found']);

type Filter = { scope: FeedScope; groupSlug: string | null; page: number };

function parseFilter(query: Search): Filter {
  const scope: FeedScope = query.view === 'all' ? 'all' : 'following';
  const groupSlug = typeof query.group === 'string' ? query.group : null;
  return { scope: groupSlug ? 'all' : scope, groupSlug, page: parsePage(query.page) };
}

/** The feed URL for these filters. */
function feedHref({ scope, groupSlug, page }: Filter): string {
  const q = new URLSearchParams();
  if (scope === 'all') q.set('view', 'all');
  if (groupSlug) q.set('group', groupSlug);
  if (page > 1) q.set('page', String(page));
  return q.size ? `/announcements?${q}` : '/announcements';
}

type Loaded =
  | { state: 'ok'; feed: FeedPage; groups: DirectoryGroup[]; group: Group | null }
  | { state: 'no-group' }
  | { state: 'error' };

async function load(viewerId: number, filter: Filter): Promise<Loaded> {
  try {
    const db = await getDb();
    const group = filter.groupSlug ? await getGroupBySlug(db, filter.groupSlug) : null;
    if (filter.groupSlug && !group) return { state: 'no-group' };
    const [feed, groups] = await Promise.all([
      listFeed(db, viewerId, { scope: filter.scope, groupId: group?.id ?? null, page: filter.page }),
      listGroupDirectory(db, viewerId),
    ]);
    return { state: 'ok', feed, groups, group };
  } catch (e) {
    console.error('Loading /announcements failed:', e);
    return { state: 'error' };
  }
}

export default async function AnnouncementsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const query = await searchParams;
  const filter = parseFilter(query);
  const user = await requireUser(feedHref(filter));
  const result = await load(user.id, filter);
  const notice = noticeFor(query.notice);
  // Follow and Unfollow jump back to #groups, so their notice shows there.
  const followNotice = typeof query.notice === 'string' && FOLLOW_NOTICES.has(query.notice);
  const now = new Date();

  return (
    <div className="gso-container">
      <PageHeader
        title="Announcements"
        lede="Updates from clubs and other groups across the GSB."
        actions={
          canPost(user) ? (
            <Link href="/announcements/new" className="gso-btn gso-btn--primary">
              Post announcement
            </Link>
          ) : undefined
        }
      />
      <div className="app-stack">
        {!followNotice && <NoticeAlert notice={notice} />}
        {result.state === 'error' && (
          <Alert variant="error" title="We couldn't load announcements">
            Try again in a minute.
            {process.env.NODE_ENV !== 'production' && ' (Dev: run npm run db:migrate, and check the terminal for the error.)'}
          </Alert>
        )}
        {result.state === 'no-group' && (
          <EmptyState
            icon={<Megaphone aria-hidden="true" />}
            title="We couldn't find that group"
            body="It may have been removed, or the link may be wrong."
            action={
              <Link href="/announcements?view=all" className="gso-btn gso-btn--secondary">
                See all announcements
              </Link>
            }
          />
        )}
        {result.state === 'ok' && (
          <div className="app-split">
            <section className="app-section" aria-labelledby="feed">
              <FeedHeading filter={filter} group={result.group} />
              <Feed result={result} filter={filter} canPost={canPost(user)} now={now} />
            </section>
            <GroupDirectory
              groups={result.groups}
              returnTo={feedHref({ ...filter, page: 1 })}
              notice={followNotice ? <NoticeAlert notice={notice} /> : null}
            />
          </div>
        )}
      </div>
    </div>
  );
}

function FeedHeading({ filter, group }: { filter: Filter; group: Group | null }) {
  if (group) {
    return (
      <>
        <h2 id="feed" className="heading-2">
          {group.name}
        </h2>
        <p>
          <Link href="/announcements" className="gso-link">
            Back to your feed
          </Link>
        </p>
      </>
    );
  }
  return (
    <>
      <h2 id="feed" className="app-sr-only">
        {filter.scope === 'all' ? 'Announcements from all groups' : 'Announcements from groups you follow'}
      </h2>
      <div>
        <nav aria-label="Which announcements" className="gso-tabs">
          <Link href="/announcements" aria-current={filter.scope === 'following' ? 'page' : undefined}>
            Following
          </Link>
          <Link href="/announcements?view=all" aria-current={filter.scope === 'all' ? 'page' : undefined}>
            All groups
          </Link>
        </nav>
      </div>
    </>
  );
}

function Feed({
  result,
  filter,
  canPost,
  now,
}: {
  result: Extract<Loaded, { state: 'ok' }>;
  filter: Filter;
  canPost: boolean;
  now: Date;
}) {
  const { feed, groups, group } = result;
  const first = (feed.page - 1) * LIMITS.pageSize + 1;

  if (feed.items.length === 0) {
    if (feed.page > 1) {
      return (
        <EmptyState
          icon={<Megaphone aria-hidden="true" />}
          title="No more announcements"
          body="You've reached the end of the feed."
          action={
            <Link href={feedHref({ ...filter, page: 1 })} className="gso-btn gso-btn--secondary">
              Back to newest
            </Link>
          }
        />
      );
    }
    return <EmptyFeed filter={filter} group={group} following={groups.filter((g) => g.following).length} canPost={canPost} />;
  }

  return (
    <>
      {feed.page > 1 && (
        <p className="gso-help app-tabular">
          Showing {first}–{first + feed.items.length - 1}
          {' · '}
          <Link href={feedHref({ ...filter, page: 1 })} className="gso-link">
            Back to newest
          </Link>
        </p>
      )}
      <ul className="app-plainlist">
        {feed.items.map((item) => (
          <li key={item.id}>
            <AnnouncementCard item={item} now={now} />
          </li>
        ))}
      </ul>
      {feed.hasMore && feed.page < LIMITS.maxPage && (
        <div className="app-actions">
          <Link href={`${feedHref({ ...filter, page: feed.page + 1 })}#feed`} className="gso-btn gso-btn--secondary">
            Show more
          </Link>
        </div>
      )}
    </>
  );
}

function EmptyFeed({ filter, group, following, canPost }: { filter: Filter; group: Group | null; following: number; canPost: boolean }) {
  const icon = <Megaphone aria-hidden="true" />;
  if (group) {
    return (
      <EmptyState
        icon={icon}
        title={`${group.name} hasn't posted yet`}
        body="Follow the group, and its announcements show up in your feed when it does."
      />
    );
  }
  if (filter.scope === 'all') {
    return (
      <EmptyState
        icon={icon}
        title="No announcements yet"
        body="When group leaders post updates, they show up here."
        action={
          canPost ? (
            <Link href="/announcements/new" className="gso-btn gso-btn--secondary">
              Post announcement
            </Link>
          ) : undefined
        }
      />
    );
  }
  if (following === 0) {
    return (
      <EmptyState
        icon={icon}
        title="Your feed is empty"
        body="Follow groups to see their announcements here."
        action={
          <a href="#groups" className="gso-btn gso-btn--secondary">
            Browse groups
          </a>
        }
      />
    );
  }
  return (
    <EmptyState
      icon={icon}
      title="No announcements yet"
      body="The groups you follow haven't posted anything yet. See what other groups are saying."
      action={
        <Link href="/announcements?view=all" className="gso-btn gso-btn--secondary">
          See all groups
        </Link>
      }
    />
  );
}
