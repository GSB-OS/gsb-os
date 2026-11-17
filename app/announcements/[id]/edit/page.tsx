// /announcements/[id]/edit: change or delete an announcement. Only its
// author (still a leader or admin) or an admin. Deleting asks on the page
// first (?confirm=delete), as design-system/voice-and-writing.md says.

import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { TriangleAlert } from 'lucide-react';
import { currentUser, getDb, listGroupsWithSlugs } from '@/lib/announcements/foundation.ts';
import { getAnnouncement } from '@/lib/announcements/queries.ts';
import { REFUSALS, canEdit, parseId } from '@/lib/announcements/rules.js';
import { deleteAnnouncementAction } from '@/lib/announcements/actions.ts';
import { noticeFor } from '@/lib/announcements/notices.ts';
import { AnnouncementForm } from '@/components/announcements/AnnouncementForm.tsx';
import { SubmitButton } from '@/components/announcements/SubmitButton.tsx';
import { Alert, NoticeAlert, PageHeader, SignedOut } from '@/components/announcements/ui.tsx';

export const metadata: Metadata = { title: 'Edit announcement' };
export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function EditAnnouncementPage({ params, searchParams }: Props) {
  const [{ id: raw }, query] = await Promise.all([params, searchParams]);
  const id = parseId(raw);
  if (id === null) notFound();
  const user = await currentUser().catch(() => null);
  if (!user) {
    return (
      <div className="gso-container">
        <PageHeader title="Edit announcement" />
        <SignedOut />
      </div>
    );
  }
  const db = await getDb();
  const a = await getAnnouncement(db, id);
  if (!a) notFound();
  if (!canEdit(user, a)) {
    return (
      <div className="gso-container">
        <PageHeader title="Edit announcement" />
        <Alert variant="error" title={REFUSALS.cannot_edit} />
      </div>
    );
  }
  const confirming = query.confirm === 'delete';
  return (
    <div className="gso-container">
      <PageHeader title="Edit announcement" lede={`Posted in ${a.groupName}.`} />
      <NoticeAlert notice={noticeFor(query.notice)} />
      <div className="app-stack">
        <AnnouncementForm
          mode="edit"
          id={a.id}
          groups={await listGroupsWithSlugs(db)}
          initial={{ groupId: String(a.groupId), title: a.title, body: a.body }}
        />
        <section aria-labelledby="delete-heading" className="app-stack app-stack--tight">
          <h2 id="delete-heading" className="heading-3">
            Delete announcement
          </h2>
          {confirming ? (
            <div className="gso-alert gso-alert--warning">
              <TriangleAlert aria-hidden="true" />
              <div className="app-stack app-stack--tight">
                <p className="gso-alert__title">Delete “{a.title}”? Students will no longer see it. This can't be undone.</p>
                <div className="app-form__actions">
                  <form action={deleteAnnouncementAction}>
                    <input type="hidden" name="id" value={a.id} />
                    <SubmitButton className="gso-btn gso-btn--danger" pendingLabel="Deleting…">
                      Delete announcement
                    </SubmitButton>
                  </form>
                  <Link href={`/announcements/${a.id}/edit`} className="gso-btn gso-btn--ghost">
                    Keep it
                  </Link>
                </div>
              </div>
            </div>
          ) : (
            <p>
              <Link href={`/announcements/${a.id}/edit?confirm=delete`} className="gso-btn gso-btn--danger">
                Delete announcement
              </Link>
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
