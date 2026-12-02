// One event in the /events grid, in the Card pattern for Events
// (design-system/components/Card.md): a date block beside the category chip, title, "date and time ·
// place" and the description's first line, then who's hosting it and, for events created here,
// capacity. Testers cared who hosts an event, not which site it came from (user test, Dec 2), so
// the source shows only when there's no host (Stanford calendars).
// The whole card links to the event page: the title's link is stretched over
// it (app-card-link), so the save star in the corner can be a button of its own.

import Link from 'next/link';
import type { ReactNode } from 'react';
import { SEP, cardSummary, deadlineLine, formatCapacity, formatEventWhen } from '@/lib/events/format.js';
import type { EventListItem } from '@/lib/events/queries.ts';
import { isImported } from '@/lib/events/sources.js';
import { eventHref } from '@/lib/events/backlink.js';
import { CapacityMeter, CategoryChip, DateBlock, SourceChip } from './ui.tsx';
import { SaveButton } from './SaveButton.tsx';

/** `badge`: an extra chip in the footer, such as "Going" or "Waitlist #2" on My events. */
/** `headingLevel`: 3 when the grid sits under a section heading (My events). */
/** `back`: the view this card is on, so the event page's back link returns there. */
/** `saved`: whether the viewer starred it; leave out for no star. */
export function EventCard({
  event,
  badge,
  headingLevel = 2,
  back,
  saved,
}: {
  event: EventListItem;
  badge?: ReactNode;
  headingLevel?: 2 | 3;
  back?: string;
  saved?: boolean;
}) {
  const Title = headingLevel === 3 ? 'h3' : 'h2';
  const when = formatEventWhen(event.startsAt, event.endsAt);
  const summary = cardSummary(event.description);
  // For trips and events that fill up, the deadline matters more than the date (user test, Dec 2).
  const deadline = event.status === 'cancelled' ? null : deadlineLine(event.signupDeadline, new Date());
  const showMeter = event.capacity !== null && event.status !== 'cancelled' && !isImported(event.source);
  return (
    <article className="gso-card gso-card--interactive app-event-card-wrap">
      <div className="app-event-card">
        <DateBlock instant={event.startsAt} />
        <div className="app-event-card__body">
          <CategoryChip category={event.category} />
          <Title className="gso-card__title">
            <Link href={eventHref(event.id, back)} className="app-card-link">
              {event.title}
            </Link>
          </Title>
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
      {saved !== undefined && <SaveButton eventId={event.id} title={event.title} saved={saved} back={back} variant="icon" />}
    </article>
  );
}
