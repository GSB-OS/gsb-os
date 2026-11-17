// /announcements/new: post an announcement. Group leaders and admins only;
// the server action checks again, so hiding the form is only a convenience.

import type { Metadata } from 'next';
import { currentUser, getDb, listGroupsWithSlugs } from '@/lib/announcements/foundation.ts';
import { REFUSALS, canPost, parseId } from '@/lib/announcements/rules.js';
import { AnnouncementForm } from '@/components/announcements/AnnouncementForm.tsx';
import { Alert, PageHeader, SignedOut } from '@/components/announcements/ui.tsx';

export const metadata: Metadata = { title: 'Post announcement' };
export const dynamic = 'force-dynamic';

export default async function NewAnnouncementPage({ searchParams }: { searchParams: Promise<{ group?: string | string[] }> }) {
  const user = await currentUser().catch(() => null);
  const group = parseId((await searchParams).group);
  return (
    <div className="gso-container">
      <PageHeader title="Post announcement" lede="Everyone signed in can read it. Students who follow the group see it first." />
      {!user && <SignedOut />}
      {user && !canPost(user) && <Alert variant="error" title={REFUSALS.cannot_post} />}
      {user && canPost(user) && (
        <AnnouncementForm
          mode="create"
          groups={await listGroupsWithSlugs(await getDb())}
          initial={{ groupId: group ? String(group) : '', title: '', body: '' }}
        />
      )}
    </div>
  );
}
