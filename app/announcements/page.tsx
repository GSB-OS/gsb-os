// /announcements: the feed, newest first. "All groups" or "Groups I follow"
// (?view=following), 20 at a time (?before= for older ones).
// Copy follows design-system/voice-and-writing.md.

import type { Metadata } from 'next';
import Link from 'next/link';
import { Megaphone } from 'lucide-react';
import { currentUser, getDb } from '@/lib/announcements/foundation.ts';
import { listAnnouncements, type Page } from '@/lib/announcements/queries.ts';
import { canEdit, canPost, parseId } from '@/lib/announcements/rules.js';
import { noticeFor } from '@/lib/announcements/notices.ts';
import { AnnouncementCard } from '@/components/announcements/AnnouncementCard.tsx';
import { AnnouncementsNav, LoadError, NoticeAlert, PageHeader, SignedOut } from '@/components/announcements/ui.tsx';

export const metadata: Metadata = { title: 'Announcements' };
export const dynamic = 'force-dynamic';

type Params = Promise<Record<string, string | string[] | undefined>>;

export default async function AnnouncementsPage({ searchParams }: { searchParams: Params }) {
  const query = await searchParams;
  const following = query.view === 'following';
  const before = parseId(query.before);
  const user = await currentUser().catch(() => null);
  let page: Page | null = null;
  let failed = false;
  if (user) {
    try {
      page = await listAnnouncements(await getDb(), { viewerId: user.id, following, before });
    } catch (e) {
      console.error('Loading /announcements failed:', (e as Error).message);
      failed = true;
    }
  }
  const tabHref = (f: boolean) => (f ? '/announcements?view=following' : '/announcements');
  const olderHref = page?.olderThan ? `${tabHref(following)}${following ? '&' : '?'}before=${page.olderThan}` : null;
  return (
    <div className="gso-container">
      <PageHeader
        title="Announcements"
        lede="Updates from clubs and groups across the GSB."
        actions={
          canPost(user) ? (
            <Link href="/announcements/new" className="gso-btn gso-btn--primary">
              Post announcement
            </Link>
          ) : undefined
        }
      />
      <AnnouncementsNav current="feed" />
      <NoticeAlert notice={noticeFor(query.notice)} />
      {!user && <SignedOut />}
      {failed && <LoadError what="announcements" />}
      {page && (
        <div className="app-stack">
          <div>
          <div className="gso-tabs" aria-label="Which announcements">
            <Link href={tabHref(false)} aria-current={!following ? 'page' : undefined}>
              All groups
            </Link>
            <Link href={tabHref(true)} aria-current={following ? 'page' : undefined}>
              Groups I follow
            </Link>
          </div>
          </div>
          {page.items.length === 0 ? (
            <div className="gso-empty">
              <Megaphone aria-hidden="true" />
              {following && !before ? (
                <>
                  <h2 className="gso-empty__title">Nothing from the groups you follow yet</h2>
                  <p className="gso-empty__body">Follow a few groups, and their announcements show up here and on your home page.</p>
                  <Link href="/announcements/groups" className="gso-btn gso-btn--secondary">
                    Browse groups
                  </Link>
                </>
              ) : (
                <>
                  <h2 className="gso-empty__title">No announcements yet</h2>
                  <p className="gso-empty__body">When group leaders post updates, they show up here.</p>
                </>
              )}
            </div>
          ) : (
            <div className="app-feed">
              {page.items.map((a) => (
                <AnnouncementCard key={a.id} announcement={a} canEdit={canEdit(user, a)} />
              ))}
            </div>
          )}
          {(olderHref || before) && (
            <nav aria-label="More announcements" className="app-subnav">
              {before && (
                <Link href={tabHref(following)} className="gso-link">
                  Back to the newest
                </Link>
              )}
              {olderHref && (
                <Link href={olderHref} className="gso-link">
                  Show older announcements
                </Link>
              )}
            </nav>
          )}
        </div>
      )}
    </div>
  );
}
