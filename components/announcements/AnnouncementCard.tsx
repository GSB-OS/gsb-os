// One announcement: group, title, "who · when", then the text. The group
// name links to its page; leaders who can change it get an Edit link.

import Link from 'next/link';
import type { Announcement } from '@/lib/announcements/queries.ts';
import { formatDateTime } from '@/lib/events/format.js';
import { shortName } from '@/components/layout/AccountMenu.tsx';

const SEP = ' · ';

export function AnnouncementCard({
  announcement: a,
  canEdit,
  headingLevel = 2,
  showGroup = true,
  clamp = false,
}: {
  announcement: Announcement;
  canEdit: boolean;
  headingLevel?: 2 | 3;
  showGroup?: boolean;
  /** Home page: a few lines of the text, with a link to the full post. */
  clamp?: boolean;
}) {
  const Title = headingLevel === 3 ? 'h3' : 'h2';
  const meta = [a.authorName ? shortName(a.authorName) : null, formatDateTime(a.createdAt), a.editedAt ? 'edited' : null]
    .filter(Boolean)
    .join(SEP);
  return (
    <article className="gso-card app-announcement" id={`announcement-${a.id}`}>
      {showGroup && (
        <p className="app-announcement__group">
          <Link href={`/announcements/groups/${a.groupSlug}`} className="gso-link">
            {a.groupName}
          </Link>
        </p>
      )}
      <Title className="gso-card__title">{a.title}</Title>
      <p className="gso-card__meta">{meta}</p>
      <p className={clamp ? 'body app-announcement__body app-announcement__body--clamp' : 'body app-announcement__body'}>{a.body}</p>
      {(canEdit || clamp) && (
        <div className="gso-card__footer">
          {clamp && (
            <Link href={`/announcements#announcement-${a.id}`} className="gso-link body-sm">
              Read announcement<span className="app-sr-only">: {a.title}</span>
            </Link>
          )}
          {canEdit && (
            <Link href={`/announcements/${a.id}/edit`} className="gso-link body-sm">
              Edit<span className="app-sr-only"> {a.title}</span>
            </Link>
          )}
        </div>
      )}
    </article>
  );
}
