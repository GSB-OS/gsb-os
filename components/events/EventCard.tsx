// One event in the /events grid, in the Card pattern for Events
// (design-system/components/Card.md): category chip, title, "date and time ·
// place", then capacity. The whole card links to the event page.

import Link from 'next/link';
import { SEP, formatCapacity, formatEventWhen } from '@/lib/events/format.js';
import type { EventListItem } from '@/lib/events/queries.ts';
import { CategoryChip } from './ui.tsx';

export function EventCard({ event }: { event: EventListItem }) {
  const when = formatEventWhen(event.startsAt, event.endsAt);
  return (
    <Link href={`/events/${event.id}`} className="gso-card">
      <div>
        <CategoryChip category={event.category} />
      </div>
      <h2 className="gso-card__title">{event.title}</h2>
      <p className="gso-card__meta">{event.location ? `${when}${SEP}${event.location}` : when}</p>
      <div className="gso-card__footer">
        {event.status === 'cancelled' ? (
          <span className="gso-chip gso-chip--danger gso-chip--plain">Cancelled</span>
        ) : (
          <p className="gso-card__meta app-tabular">{formatCapacity(event)}</p>
        )}
      </div>
    </Link>
  );
}
