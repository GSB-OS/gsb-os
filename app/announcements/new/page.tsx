// The /announcements/new page, where group leaders and admins post an
// announcement. The server action checks again and applies the daily limit,
// so hiding the form is only a convenience.

import type { Metadata } from 'next';
import Link from 'next/link';
import { getDb, listGroups, requireUser, type Group } from '@/lib/announcements/foundation.ts';
import { REFUSALS, canPost, canPostFor } from '@/lib/announcements/rules.ts';
import { AnnouncementForm } from '@/components/announcements/AnnouncementForm.tsx';
import { Alert, PageHeader } from '@/components/announcements/ui.tsx';

export const metadata: Metadata = { title: 'Post announcement' };
export const dynamic = 'force-dynamic';

export default async function NewAnnouncementPage() {
  const user = await requireUser('/announcements/new');
  let groups: Group[] | null = null;
  if (canPost(user)) {
    try {
      groups = (await listGroups(await getDb())).filter((g) => canPostFor(user, g.id));
    } catch (e) {
      console.error('Loading /announcements/new failed:', e);
    }
  }

  return (
    <div className="gso-container">
      <PageHeader title="Post announcement" lede="Everyone who follows the group sees it in their feed and on Home." />
      {!canPost(user) ? (
        <div className="app-stack">
          <Alert variant="info" title={REFUSALS.cannot_post}>
            Follow groups to see their announcements in your feed.
          </Alert>
          <p>
            <Link href="/announcements" className="gso-link">
              Back to announcements
            </Link>
          </p>
        </div>
      ) : groups === null ? (
        <Alert variant="error" title="We couldn't load this page">
          Try again in a minute.
        </Alert>
      ) : groups.length === 0 ? (
        <Alert variant="info" title="There are no groups to post for yet">
          An admin adds groups. Once there&apos;s one, you can post for it here.
        </Alert>
      ) : (
        <AnnouncementForm
          mode="create"
          groups={groups}
          backHref="/announcements"
          initial={{ groupId: groups.length === 1 ? String(groups[0].id) : '', title: '', body: '', pinned: false }}
        />
      )}
    </div>
  );
}
