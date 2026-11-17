// /announcements/groups/[slug]: one group's page, its announcements newest
// first (20 at a time), and Follow/Unfollow.

import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Megaphone } from 'lucide-react';
import { currentUser, getDb, getGroupBySlug } from '@/lib/announcements/foundation.ts';
import { followerCount, isFollowing, listAnnouncements } from '@/lib/announcements/queries.ts';
import { canEdit, canPost, parseId } from '@/lib/announcements/rules.js';
import { noticeFor } from '@/lib/announcements/notices.ts';
import { AnnouncementCard } from '@/components/announcements/AnnouncementCard.tsx';
import { FollowButton } from '@/components/announcements/FollowButton.tsx';
import { AnnouncementsNav, NoticeAlert, PageHeader, SignedOut } from '@/components/announcements/ui.tsx';

export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const group = await getGroupBySlug(await getDb(), (await params).slug).catch(() => null);
  return { title: group?.name ?? 'Group' };
}

export default async function GroupPage({ params, searchParams }: Props) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const user = await currentUser().catch(() => null);
  if (!user) {
    return (
      <div className="gso-container">
        <PageHeader title="Group" />
        <SignedOut />
      </div>
    );
  }
  const db = await getDb();
  const group = await getGroupBySlug(db, slug);
  if (!group) notFound();
  const before = parseId(query.before);
  const [page, following, followers] = await Promise.all([
    listAnnouncements(db, { viewerId: user.id, groupId: group.id, before }),
    isFollowing(db, user.id, group.id),
    followerCount(db, group.id),
  ]);
  const here = `/announcements/groups/${group.slug}`;
  return (
    <div className="gso-container">
      <PageHeader
        title={group.name}
        lede={`${followers} ${followers === 1 ? 'student follows' : 'students follow'} this group.`}
        actions={
          <div className="app-subnav">
            <FollowButton groupId={group.id} groupName={group.name} following={following} back={here} />
            {canPost(user) && (
              <Link href={`/announcements/new?group=${group.id}`} className="gso-btn gso-btn--sm gso-btn--secondary">
                Post announcement
              </Link>
            )}
          </div>
        }
      />
      <AnnouncementsNav current={null} />
      <NoticeAlert notice={noticeFor(query.notice)} />
      {page.items.length === 0 ? (
        <div className="gso-empty">
          <Megaphone aria-hidden="true" />
          <h2 className="gso-empty__title">No announcements from {group.name} yet</h2>
          <p className="gso-empty__body">Follow the group to see its updates on your home page when they're posted.</p>
        </div>
      ) : (
        <div className="app-stack">
          <div className="app-feed">
            {page.items.map((a) => (
              <AnnouncementCard key={a.id} announcement={a} canEdit={canEdit(user, a)} showGroup={false} />
            ))}
          </div>
          {page.olderThan && (
            <Link href={`${here}?before=${page.olderThan}`} className="gso-link">
              Show older announcements
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
