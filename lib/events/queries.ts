// Read queries for the Events module. Every function takes the database as
// its first argument, so tests can pass an in-memory PGlite.

import { getGroup, getUserNames, type Db, type Group, type User } from './foundation.ts';
import { canManageEvent, canSeeAttendees, isEventOpen, summarize, waitlistInOrder } from './signups.js';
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
 * Events that haven't ended yet, soonest first, with their counts, optionally
 * one category only. Cancelled events stay in the list (shown as cancelled)
 * so students who planned to go find out. Counts only: attendee names are
 * never returned here.
 */
export async function listUpcomingEvents(
  db: Db,
  { now, category = null }: { now: Date; category?: Category | null },
): Promise<EventListItem[]> {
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
      where e.ends_at > $1 and ($2::text is null or e.category = $2)
      group by e.id
      order by e.starts_at, e.id`,
    [now, category],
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

export type EventDetail = {
  id: number;
  title: string;
  description: string | null;
  category: Category;
  location: string | null;
  startsAt: Date;
  endsAt: Date;
  capacity: number | null;
  status: 'scheduled' | 'cancelled';
  createdBy: number | null;
  groupId: number | null;
  group: Group | null;
  counts: { going: number; waitlist: number; capacity: number | null; spotsLeft: number | null };
  /** Whether sign-ups are open, and if not, why. */
  open: { ok: true } | { ok: false; reason: 'cancelled' | 'started' };
  /** The viewer's own sign-up. Position is 1-based, waitlist only. */
  mine: { status: 'going' | 'waitlist'; position: number | null } | null;
  canManage: boolean;
  /**
   * Names of who's going and who's waiting (in order). Only for the
   * organizer and admins; null for everyone else, so no page can show them
   * by accident.
   */
  attendees: { going: string[]; waitlist: string[] } | null;
};

/** One event as the viewer may see it, or null if it doesn't exist. */
export async function getEventDetail(
  db: Db,
  eventId: number,
  viewer: Pick<User, 'id' | 'role'> | null,
  { now }: { now: Date },
): Promise<EventDetail | null> {
  const [row] = await db.query<{
    id: number;
    title: string;
    description: string | null;
    category: Category;
    location: string | null;
    starts_at: Date | string;
    ends_at: Date | string;
    capacity: number | null;
    status: 'scheduled' | 'cancelled';
    created_by: number | null;
    group_id: number | null;
  }>(
    `select id, title, description, category, location, starts_at, ends_at, capacity, status, created_by, group_id
       from events where id = $1`,
    [eventId],
  );
  if (!row) return null;

  const signups = (
    await db.query<{ id: number; user_id: number; status: 'going' | 'waitlist'; created_at: Date | string }>(
      'select id, user_id, status, created_at from event_signups where event_id = $1 order by created_at, id',
      [eventId],
    )
  ).map((s) => ({ id: s.id, userId: s.user_id, status: s.status, createdAt: new Date(s.created_at) }));

  const event = { capacity: row.capacity, status: row.status, startsAt: new Date(row.starts_at), createdBy: row.created_by };
  const own = viewer ? signups.find((s) => s.userId === viewer.id) : undefined;
  const waitlist = waitlistInOrder(signups);

  let attendees: EventDetail['attendees'] = null;
  if (canSeeAttendees(viewer, event)) {
    const going = signups.filter((s) => s.status === 'going');
    const names = await getUserNames(db, signups.map((s) => s.userId));
    const nameOf = (id: number) => names.get(id) ?? 'Deleted account';
    attendees = { going: going.map((s) => nameOf(s.userId)), waitlist: waitlist.map((s) => nameOf(s.userId)) };
  }

  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category,
    location: row.location,
    startsAt: event.startsAt,
    endsAt: new Date(row.ends_at),
    capacity: row.capacity,
    status: row.status,
    createdBy: row.created_by,
    groupId: row.group_id,
    group: row.group_id === null ? null : await getGroup(db, row.group_id),
    counts: summarize(event, signups),
    open: isEventOpen(event, now),
    mine: own
      ? { status: own.status, position: own.status === 'waitlist' ? waitlist.findIndex((s) => s.id === own.id) + 1 : null }
      : null,
    canManage: canManageEvent(viewer, event),
    attendees,
  };
}
