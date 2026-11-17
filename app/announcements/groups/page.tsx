// /announcements/groups: every group, how many follow it, and Follow/Unfollow.

import type { Metadata } from 'next';
import Link from 'next/link';
import { Users } from 'lucide-react';
import { currentUser, getDb } from '@/lib/announcements/foundation.ts';
import { listGroupSummaries, type GroupSummary } from '@/lib/announcements/queries.ts';
import { noticeFor } from '@/lib/announcements/notices.ts';
import { FollowButton } from '@/components/announcements/FollowButton.tsx';
import { AnnouncementsNav, LoadError, NoticeAlert, PageHeader, SignedOut } from '@/components/announcements/ui.tsx';

export const metadata: Metadata = { title: 'Groups' };
export const dynamic = 'force-dynamic';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default async function GroupsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const user = await currentUser().catch(() => null);
  let groups: GroupSummary[] | null = null;
  let failed = false;
  if (user) {
    try {
      groups = await listGroupSummaries(await getDb(), user.id);
    } catch (e) {
      console.error('Loading /announcements/groups failed:', (e as Error).message);
      failed = true;
    }
  }
  return (
    <div className="gso-container">
      <PageHeader title="Groups" lede="Follow a group to see its announcements first, here and on your home page." />
      <AnnouncementsNav current="groups" />
      <NoticeAlert notice={noticeFor(query.notice)} />
      {!user && <SignedOut />}
      {failed && <LoadError what="groups" />}
      {groups && groups.length === 0 && (
        <div className="gso-empty">
          <Users aria-hidden="true" />
          <h2 className="gso-empty__title">No groups yet</h2>
          <p className="gso-empty__body">An admin adds clubs and groups. Check back soon.</p>
        </div>
      )}
      {groups && groups.length > 0 && (
        <ul className="gso-grid app-plain-list">
          {groups.map((g) => (
            <li key={g.id} className="gso-card">
              <h2 className="gso-card__title">
                <Link href={`/announcements/groups/${g.slug}`} className="gso-link">
                  {g.name}
                </Link>
              </h2>
              <p className="gso-card__meta app-tabular">
                {plural(g.followers, 'follower', 'followers')} · {plural(g.announcements, 'announcement', 'announcements')}
              </p>
              <div className="gso-card__footer">
                {g.following && <span className="gso-chip gso-chip--success gso-chip--plain">Following</span>}
                <FollowButton groupId={g.id} groupName={g.name} following={g.following} back="/announcements/groups" />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
