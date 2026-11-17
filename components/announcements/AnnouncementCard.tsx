// One announcement in the feed. It has a Pinned chip if pinned, the title
// linking to the full announcement, "Posted by Consulting Club · 2 h ago" and
// the start of the body. A div card with a title link (Card.md), since the card holds
// more text than a link should.

import Link from 'next/link';
import type { FeedItem } from '@/lib/announcements/queries.ts';
import { SEP, excerpt, formatPosted } from '@/lib/announcements/format.ts';
import { PinnedChip } from './ui.tsx';

export function AnnouncementCard({ item, now, headingLevel = 3 }: { item: FeedItem; now: Date; headingLevel?: 2 | 3 }) {
  const Title = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <article className="gso-card">
      {item.pinned && (
        <div>
          <PinnedChip />
        </div>
      )}
      <Title className="gso-card__title">
        <Link href={`/announcements/${item.id}`} className="app-title-link">
          {item.title}
        </Link>
      </Title>
      <p className="gso-card__meta">
        Posted by {item.group.name}
        {SEP}
        <time dateTime={item.createdAt.toISOString()}>{formatPosted(item.createdAt, now)}</time>
      </p>
      <p className="app-preview">{excerpt(item.preview)}</p>
    </article>
  );
}
