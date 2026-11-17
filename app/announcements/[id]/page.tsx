// The /announcements/[id] page shows one announcement in full. The author or an admin can
// edit it, and delete it after confirming on the page (?confirm=delete). An
// admin deleting someone else's announcement "removes" it, in the writing
// guide's words for moderation.

import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb, requireUser } from '@/lib/announcements/foundation.ts';
import { getAnnouncement, type Announcement } from '@/lib/announcements/queries.ts';
import { canManageAnnouncement, parseId } from '@/lib/announcements/rules.ts';
import { noticeFor } from '@/lib/announcements/notices.ts';
import { deleteAnnouncementAction } from '@/lib/announcements/actions.ts';
import { SEP, formatDateTime, formatPosted, shortName } from '@/lib/announcements/format.ts';
import { Alert, NoticeAlert, PageHeader, PinnedChip } from '@/components/announcements/ui.tsx';

export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type Loaded = { state: 'ok'; announcement: Announcement } | { state: 'missing' } | { state: 'error' };

async function load(id: number | null): Promise<Loaded> {
  if (id === null) return { state: 'missing' };
  try {
    const announcement = await getAnnouncement(await getDb(), id);
    return announcement ? { state: 'ok', announcement } : { state: 'missing' };
  } catch (e) {
    console.error(`Loading /announcements/${id} failed:`, e);
    return { state: 'error' };
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const result = await load(parseId((await params).id));
  return { title: result.state === 'ok' ? result.announcement.title : 'Announcements' };
}

export default async function AnnouncementPage({ params, searchParams }: Props) {
  const raw = (await params).id;
  const user = await requireUser(`/announcements/${encodeURIComponent(raw)}`);
  const result = await load(parseId(raw));
  if (result.state === 'missing') notFound();
  const query = await searchParams;

  if (result.state === 'error') {
    return (
      <div className="gso-container">
        <PageHeader title="Announcements" />
        <Alert variant="error" title="We couldn't load this announcement">
          Try again in a minute.
        </Alert>
      </div>
    );
  }

  const a = result.announcement;
  const now = new Date();
  const canManage = canManageAnnouncement(user, a);
  const isAuthor = a.authorId !== null && a.authorId === user.id;
  const verb = isAuthor ? 'Delete' : 'Remove';
  const confirmDelete = canManage && query.confirm === 'delete';
  const edited = a.updatedAt.getTime() - a.createdAt.getTime() > 60_000;

  return (
    <div className="gso-container">
      <PageHeader
        title={a.title}
        lede={
          <>
            Posted by{' '}
            <Link href={`/announcements?view=all&group=${a.group.slug}`} className="gso-link">
              {a.group.name}
            </Link>
            {SEP}
            <time dateTime={a.createdAt.toISOString()}>{formatPosted(a.createdAt, now)}</time>
          </>
        }
        actions={
          canManage ? (
            <Link href={`/announcements/${a.id}/edit`} className="gso-btn gso-btn--secondary">
              Edit announcement
            </Link>
          ) : undefined
        }
      />
      <div className="app-stack">
        <NoticeAlert notice={noticeFor(query.notice)} />

        <article className="app-section">
          {a.pinned && (
            <div className="app-chips">
              <PinnedChip />
            </div>
          )}
          <p className="app-reading">{a.body}</p>
          <p className="gso-help">
            {a.authorName ? `Written by ${shortName(a.authorName)}` : 'Written by a former member'}
            {edited && `${SEP}Edited ${formatDateTime(a.updatedAt)}`}
          </p>
        </article>

        {canManage && (
          <section className="app-section" aria-labelledby="delete">
            <h2 id="delete" className="heading-2">
              {verb} this announcement
            </h2>
            {confirmDelete ? (
              <>
                <p>
                  {verb} this announcement? Students who follow {a.group.name} won&apos;t see it anymore. This can&apos;t be
                  undone.
                </p>
                <div className="app-actions">
                  <form action={deleteAnnouncementAction}>
                    <input type="hidden" name="announcementId" value={a.id} />
                    <button type="submit" className="gso-btn gso-btn--danger">
                      {verb} announcement
                    </button>
                  </form>
                  <Link href={`/announcements/${a.id}`} className="gso-btn gso-btn--secondary">
                    Keep announcement
                  </Link>
                </div>
              </>
            ) : (
              <>
                <p className="gso-help">
                  {isAuthor
                    ? 'Deleting takes it out of every feed for good. To change it instead, edit it.'
                    : 'Admins only, for moderation. Removing takes it out of every feed for good.'}
                </p>
                <div className="app-actions">
                  <Link href={`/announcements/${a.id}?confirm=delete#delete`} className="gso-btn gso-btn--danger">
                    {verb} announcement
                  </Link>
                </div>
              </>
            )}
          </section>
        )}

        <p>
          <Link href="/announcements" className="gso-link">
            Back to announcements
          </Link>
        </p>
      </div>
    </div>
  );
}
