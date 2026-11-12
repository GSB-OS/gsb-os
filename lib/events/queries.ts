// Read queries for the Events module. Every function takes the database as
// its first argument, so tests can pass an in-memory PGlite.

import type { Db } from './foundation.ts';
import type { Category } from './validation.js';

export type EventListItem = {
  id: number;
  title: string;
  category: Category;
  location: string | null;
  startsAt: Date;
  endsAt: Date;
  capacity: number | null;
  status: 'scheduled' | 'cancelled';
  going: number;
  waitlist: number;
};

/**
 * Events that haven't ended yet, soonest first, with their counts. Cancelled
 * events stay in the list (shown as cancelled) so students who planned to go
 * find out. Counts only: attendee names are never returned here.
 */
export async function listUpcomingEvents(db: Db, { now }: { now: Date }): Promise<EventListItem[]> {
  const rows = await db.query<{
    id: number;
    title: string;
    category: Category;
    location: string | null;
    starts_at: Date | string;
    ends_at: Date | string;
    capacity: number | null;
    status: 'scheduled' | 'cancelled';
    going: number;
    waitlist: number;
  }>(
    `select e.id, e.title, e.category, e.location, e.starts_at, e.ends_at, e.capacity, e.status,
            count(s.id) filter (where s.status = 'going')::int as going,
            count(s.id) filter (where s.status = 'waitlist')::int as waitlist
       from events e
       left join event_signups s on s.event_id = e.id
      where e.ends_at > $1
      group by e.id
      order by e.starts_at, e.id`,
    [now],
  );
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    category: r.category,
    location: r.location,
    startsAt: new Date(r.starts_at),
    endsAt: new Date(r.ends_at),
    capacity: r.capacity,
    status: r.status,
    going: r.going,
    waitlist: r.waitlist,
  }));
}
