// The /announcements/[id]/edit page, where the author or an admin changes the
// title, body or pinned. The server action checks again.

import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb, requireUser } from '@/lib/announcements/foundation.ts';
import { getAnnouncement, type Announcement } from '@/lib/announcements/queries.ts';
import { REFUSALS, canManageAnnouncement, parseId } from '@/lib/announcements/rules.ts';
import { AnnouncementForm } from '@/components/announcements/AnnouncementForm.tsx';
import { Alert, PageHeader } from '@/components/announcements/ui.tsx';

export const metadata: Metadata = { title: 'Edit announcement' };
export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ id: string }> };

export default async function EditAnnouncementPage({ params }: Props) {
  const raw = (await params).id;
  const user = await requireUser(`/announcements/${encodeURIComponent(raw)}/edit`);
  const id = parseId(raw);
  if (id === null) notFound();

  let announcement: Announcement | null;
  try {
    announcement = await getAnnouncement(await getDb(), id);
  } catch (e) {
    console.error(`Loading /announcements/${id}/edit failed:`, e);
    return (
      <div className="gso-container">
        <PageHeader title="Edit announcement" />
        <Alert variant="error" title="We couldn't load this announcement">
          Try again in a minute.
        </Alert>
      </div>
    );
  }
  if (!announcement) notFound();
  const back = `/announcements/${announcement.id}`;

  return (
    <div className="gso-container">
      <PageHeader title="Edit announcement" lede={announcement.title} />
      {canManageAnnouncement(user, announcement) ? (
        <AnnouncementForm
          mode="edit"
          announcementId={announcement.id}
          groupName={announcement.group.name}
          backHref={back}
          initial={{
            groupId: String(announcement.group.id),
            title: announcement.title,
            body: announcement.body,
            pinned: announcement.pinned,
          }}
        />
      ) : (
        <div className="app-stack">
          <Alert variant="info" title={REFUSALS.cannot_manage} />
          <p>
            <Link href={back} className="gso-link">
              Back to announcement
            </Link>
          </p>
        </div>
      )}
    </div>
  );
}
