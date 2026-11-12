// One event in the /events grid, in the Card pattern for Events
// (design-system/components/Card.md): category chip, title, "date and time ·
// place", then capacity. A <div>, not a link, until the event page exists.

import { CATEGORY_LABELS } from '@/lib/events/validation.js';
import { SEP, formatCapacity, formatEventWhen } from '@/lib/events/format.js';
import type { EventListItem } from '@/lib/events/queries.ts';

export function EventCard({ event }: { event: EventListItem }) {
  const when = formatEventWhen(event.startsAt, event.endsAt);
  const cancelled = event.status === 'cancelled';
  return (
    <article className="gso-card">
      <div>
        <span className={`gso-chip gso-chip--${event.category}`}>{CATEGORY_LABELS[event.category]}</span>
      </div>
      <h2 className="gso-card__title">{event.title}</h2>
      <p className="gso-card__meta">{event.location ? `${when}${SEP}${event.location}` : when}</p>
      <div className="gso-card__footer">
        {cancelled ? (
          <span className="gso-chip gso-chip--danger gso-chip--plain">Cancelled</span>
        ) : (
          <p className="gso-card__meta app-tabular">{formatCapacity(event)}</p>
        )}
      </div>
    </article>
  );
}
