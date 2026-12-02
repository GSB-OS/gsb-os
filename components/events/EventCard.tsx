// One event in the /events grid, in the Card pattern for Events
// (design-system/components/Card.md): a date block beside the category chip, title, "date and time ·
// place" and the description's first line, then who's hosting it and, for events created here,
// capacity. Testers cared who hosts an event, not which site it came from (user test, Dec 2), so
// the source shows only when there's no host (Stanford calendars).
// The whole card links to the event page.

import Link from 'next/link';
import type { ReactNode } from 'react';
import { SEP, cardSummary, deadlineLine, formatCapacity, formatEventWhen } from '@/lib/events/format.js';
import type { EventListItem } from '@/lib/events/queries.ts';
import { isImported } from '@/lib/events/sources.js';
import { eventHref } from '@/lib/events/backlink.js';
import { CapacityMeter, CategoryChip, DateBlock, SourceChip } from './ui.tsx';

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
  const summary = cardSummary(event.description);
  // For trips and events that fill up, the deadline matters more than the date (user test, Dec 2).
  const deadline = event.status === 'cancelled' ? null : deadlineLine(event.signupDeadline, new Date());
  const showMeter = event.capacity !== null && event.status !== 'cancelled' && !isImported(event.source);
  return (
    <Link href={eventHref(event.id, back)} className="gso-card">
      <div className="app-event-card">
        <DateBlock instant={event.startsAt} />
        <div className="app-event-card__body">
          <CategoryChip category={event.category} />
          <Title className="gso-card__title">{event.title}</Title>
          <p className="gso-card__meta">{event.location ? `${when}${SEP}${event.location}` : when}</p>
          {summary && <p className="app-event-card__summary">{summary}</p>}
          {deadline && <p className={`gso-card__meta app-deadline${deadline.closed ? ' app-deadline--closed' : ''}`}>{deadline.text}</p>}
        </div>
      </div>
      <div className="gso-card__footer">
        {badge}
        {event.status === 'cancelled' && <span className="gso-chip gso-chip--danger gso-chip--plain">Cancelled</span>}
        {event.host ? (
          <p className="gso-card__meta app-event-card__host">Hosted by {event.host}</p>
        ) : (
          isImported(event.source) && <SourceChip source={event.source} />
        )}
        {/* Imported events have no sign-ups here, so no count. */}
        {!isImported(event.source) && event.status !== 'cancelled' && (
          <p className="gso-card__meta app-tabular">{formatCapacity(event)}</p>
        )}
      </div>
      {showMeter && <CapacityMeter going={event.going} capacity={event.capacity!} category={event.category} />}
    </Link>
  );
}
