// One event in the /events grid, in the Card pattern for Events
// (design-system/components/Card.md): category chip, title, "date and time ·
// place", then capacity (or, for an imported event, where it comes from).
// The whole card links to the event page.

import Link from 'next/link';
import type { ReactNode } from 'react';
import { SEP, formatCapacity, formatEventWhen } from '@/lib/events/format.js';
import type { EventListItem } from '@/lib/events/queries.ts';
import { isImported } from '@/lib/events/sources.js';
import { eventHref } from '@/lib/events/backlink.js';
import { CategoryChip, SourceChip } from './ui.tsx';

/** `badge`: an extra chip in the footer, such as "Going" or "Waitlist #2" on My events. */
/** `headingLevel`: 3 when the grid sits under a section heading (My events). */
/** `back`: the view this card is on, so the event page's back link returns there. */
export function EventCard({
  event,
  badge,
  headingLevel = 2,
  back,
}: {
  event: EventListItem;
  badge?: ReactNode;
  headingLevel?: 2 | 3;
  back?: string;
}) {
  const Title = headingLevel === 3 ? 'h3' : 'h2';
  const when = formatEventWhen(event.startsAt, event.endsAt);
  return (
    <Link href={eventHref(event.id, back)} className="gso-card">
      <div>
        <CategoryChip category={event.category} />
      </div>
      <Title className="gso-card__title">{event.title}</Title>
      <p className="gso-card__meta">{event.location ? `${when}${SEP}${event.location}` : when}</p>
      <div className="gso-card__footer">
        {badge}
        {event.status === 'cancelled' && <span className="gso-chip gso-chip--danger gso-chip--plain">Cancelled</span>}
        {/* Imported events have no sign-ups here, so their source instead of a count. */}
        {isImported(event.source) ? (
          <SourceChip source={event.source} />
        ) : (
          event.status !== 'cancelled' && <p className="gso-card__meta app-tabular">{formatCapacity(event)}</p>
        )}
      </div>
    </Link>
  );
}
