// Read queries for the Events module. Every function takes the database as
// its first argument, so tests can pass an in-memory PGlite.

import { getGroup, getUserNames, listGroups, listGroupsLedBy, type Db, type Group, type User } from './foundation.ts';
import { canCreateEvent, canManageEvent, canSeeAttendees, isEventOpen, summarize, waitlistInOrder } from './signups.js';
import { dayRange, pacificDate } from './calendar.js';
import type { Category } from './validation.js';
import { isImported, type EventSource, type Origin } from './sources.js';
import { searchPatterns } from './search.js';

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
  /** 'gsb_os', or the site an imported event comes from. */
  source: EventSource;
  /** Imported events: the event's page on its own site. */
  externalUrl: string | null;
  /** Who's behind it: the host group, or who posted a shared event. Null for Stanford calendars. */
  host: string | null;
  /** The start of the description (at most 300 characters), for the card. */
  description: string | null;
  /** When sign-ups close, if whoever shared it gave a deadline (migration 008). */
  signupDeadline: Date | null;
};

type ListRow = {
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
  source: EventSource;
  external_url: string | null;
  host: string | null;
  description: string | null;
  signup_deadline: Date | string | null;
};

const toListItem = (r: ListRow): EventListItem => ({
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
  source: r.source,
  externalUrl: r.external_url,
  host: r.host,
  description: r.description,
  signupDeadline: r.signup_deadline === null ? null : new Date(r.signup_deadline),
});

/**
 * Events with their counts, soonest first. `where` is a SQL condition on
 * events `e` using $1, $2, ... from `params`. Counts only: never names.
 * With `limit`, at most that many rows. The counts are a lateral subquery,
 * so they're worked out only for the rows returned.
 */
async function selectEvents(
  db: Db,
  where: string,
  params: unknown[],
  { limit = null }: { limit?: number | null } = {},
): Promise<EventListItem[]> {
  const rows = await db.query<ListRow>(
    `select e.id, e.title, e.category, e.location, e.starts_at, e.ends_at, e.capacity, e.status,
            e.source, e.external_url, coalesce(e.posted_by, g.name) as host, left(e.description, 300) as description,
            e.signup_deadline, c.going, c.waitlist
       from events e
       left join groups g on g.id = e.group_id
       cross join lateral (
         select count(*) filter (where s.status = 'going')::int as going,
                count(*) filter (where s.status = 'waitlist')::int as waitlist
           from event_signups s
          where s.event_id = e.id
       ) c
      where ${where}
      order by e.starts_at, e.id
      ${limit === null ? '' : `limit $${params.length + 1}`}`,
    limit === null ? params : [...params, limit],
  );
  return rows.map(toListItem);
}

/**
 * SQL for the source filter on parameter `$n`: 'groups' is events created in
 * GSB OS, 'stanford' is imported ones, null is both.
 */
const originCondition = (n: number) =>
  `($${n}::text is null or ($${n} = 'groups') = (e.source = 'gsb_os'))`;

/**
 * Leaves out the GSB website's academic calendar rows (Exams, Winter Recess,
 * first and last day of classes). They have no link, so their id starts with
 * "calendar:". Nobody attends them, so the list and Home skip them; the
 * calendar keeps them (user test, Dec 2).
 */
export const NOT_ACADEMIC_CALENDAR = "not (e.source = 'gsb_site' and e.external_id like 'calendar:%')";

/** SQL for one search word on parameter `$n` (a pattern from searchPatterns): title, description, place or host. */
const searchCondition = (n: number) =>
  `(e.title ~* $${n} or e.description ~* $${n} or e.location ~* $${n} or e.posted_by ~* $${n} or g.name ~* $${n})`;

/** Events per page on /events (COST-CONTROLS.md: 50 items per page). */
export const EVENTS_PER_PAGE = 50;

/** Where the next page of /events starts: after this event in (starts_at, id) order. */
export type EventCursor = { startsAt: Date; id: number };

export type EventPage = {
  events: EventListItem[];
  /** The cursor for the "Show more events" link, or null on the last page. */
  next: EventCursor | null;
};

/**
 * The cursor as it goes in the URL: "<starts_at in ms>-<id>", for example
 * "1794448800000-42".
 */
export function encodeCursor(cursor: EventCursor): string {
  return `${cursor.startsAt.getTime()}-${cursor.id}`;
}

/** A cursor from the URL, or null when it's missing or malformed (the list then starts at the top). */
export function parseCursor(value: unknown): EventCursor | null {
  const m = typeof value === 'string' ? /^(\d{1,15})-([1-9]\d{0,9})$/.exec(value) : null;
  if (!m) return null;
  const startsAt = new Date(Number(m[1]));
  const id = Number(m[2]);
  return Number.isNaN(startsAt.getTime()) || id > 2147483647 ? null : { startsAt, id };
}

/**
 * One page of events that haven't ended yet, optionally one category and one
 * origin only. Cancelled events stay in the list (shown as cancelled) so
 * students who planned to go find out.
 *
 * Keyset pagination on (starts_at, id): `after` is the last event of the
 * previous page, and the page holds the events after it. Reads one row more
 * than `limit` to know whether there's a next page. Event times are stored to
 * the minute or second, so the cursor's millisecond time is exact.
 */
export async function listUpcomingEventsPage(
  db: Db,
  {
    now,
    category = null,
    origin = null,
    after = null,
    search = null,
    limit = EVENTS_PER_PAGE,
  }: {
    now: Date;
    category?: Category | null;
    origin?: Origin | null;
    after?: EventCursor | null;
    /** Words to look for (?q=), already tidied by parseSearchParam. */
    search?: string | null;
    limit?: number;
  },
): Promise<EventPage> {
  const patterns = searchPatterns(search);
  const matches = patterns.map((_, i) => ` and ${searchCondition(6 + i)}`).join('');
  const rows = await selectEvents(
    db,
    `e.ends_at > $1 and ($2::text is null or e.category = $2) and ${originCondition(3)} and ${NOT_ACADEMIC_CALENDAR}
       and ($4::timestamptz is null or (e.starts_at, e.id) > ($4::timestamptz, $5::int))${matches}`,
    [now, category, origin, after?.startsAt ?? null, after?.id ?? null, ...patterns],
    { limit: limit + 1 },
  );
  const events = rows.slice(0, limit);
  const last = events.at(-1);
  return { events, next: rows.length > limit && last ? { startsAt: last.startsAt, id: last.id } : null };
}

/** The first page of listUpcomingEventsPage(): at most EVENTS_PER_PAGE events. */
export async function listUpcomingEvents(
  db: Db,
  options: { now: Date; category?: Category | null; origin?: Origin | null; search?: string | null },
): Promise<EventListItem[]> {
  return (await listUpcomingEventsPage(db, options)).events;
}

/**
 * The longest range the calendar asks for: a six-week month grid (42 days),
 * plus the extra hour of the day daylight saving ends.
 */
export const MAX_CALENDAR_RANGE_MS = (42 * 24 + 1) * 60 * 60 * 1000;

/**
 * Events that start in [start, end), for the calendar: pass the bounds from
 * monthGridRange() or weekRange() in calendar.js. Cancelled events included,
 * so the calendar can show them as cancelled. Each event belongs to the
 * Pacific day it starts on (pacificDateKey). A range longer than the
 * calendar's longest view (MAX_CALENDAR_RANGE_MS) is cut to that length.
 */
export function listEventsInRange(
  db: Db,
  {
    start,
    end,
    category = null,
    origin = null,
  }: { start: Date; end: Date; category?: Category | null; origin?: Origin | null },
): Promise<EventListItem[]> {
  const capped = new Date(Math.min(end.getTime(), start.getTime() + MAX_CALENDAR_RANGE_MS));
  return selectEvents(
    db,
    `e.starts_at >= $1 and e.starts_at < $2 and ($3::text is null or e.category = $3) and ${originCondition(4)}`,
    [start, capped, category, origin],
  );
}

/**
 * For the home dashboard: today's events plus the next 7 days (Pacific),
 * scheduled only, soonest first. Today's events that already happened are
 * included, so "Today" doesn't empty out over the afternoon.
 */
export function getUpcomingEvents(db: Db, { now = new Date() }: { now?: Date } = {}): Promise<EventListItem[]> {
  const { start, end } = dayRange(pacificDate(now), 8);
  return selectEvents(db, `e.starts_at >= $1 and e.starts_at < $2 and e.status = 'scheduled' and ${NOT_ACADEMIC_CALENDAR}`, [start, end]);
}

export type MyEvents = {
  /** Starred events (saves.ts), soonest first. */
  saved: EventListItem[];
  going: EventListItem[];
  /** With the viewer's 1-based place in line. */
  waitlist: (EventListItem & { position: number })[];
  /** Events the viewer created; null for students, who can't create events. */
  organizing: EventListItem[] | null;
};

/**
 * "My events": events the viewer is going to, waitlisted for, and (leaders
 * and admins) organizing, that haven't ended yet. Cancelled events stay, so
 * nobody finds out by an event silently disappearing.
 */
export async function getMyEvents(
  db: Db,
  viewer: Pick<User, 'id' | 'role'>,
  { now }: { now: Date },
): Promise<MyEvents> {
  const mine = await db.query<{ event_id: number; status: 'going' | 'waitlist'; position: number | null }>(
    `select event_id, status, position from (
       select event_id, user_id, status,
              case when status = 'waitlist' then
                (row_number() over (partition by event_id, status order by created_at, id))::int
              end as position
         from event_signups
     ) s
     where user_id = $1`,
    [viewer.id],
  );
  const ids = mine.map((m) => m.event_id);
  const events = ids.length ? await selectEvents(db, 'e.id = any($1) and e.ends_at > $2', [ids, now]) : [];
  const byId = new Map(mine.map((m) => [m.event_id, m]));

  return {
    saved: await selectEvents(
      db,
      'e.id in (select event_id from event_saves where user_id = $1) and e.ends_at > $2',
      [viewer.id, now],
    ),
    going: events.filter((e) => byId.get(e.id)?.status === 'going'),
    waitlist: events
      .filter((e) => byId.get(e.id)?.status === 'waitlist')
      .map((e) => ({ ...e, position: byId.get(e.id)!.position ?? 0 })),
    organizing: canCreateEvent(viewer)
      ? await selectEvents(db, 'e.created_by = $1 and e.ends_at > $2', [viewer.id, now])
      : null,
  };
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
  /** 'gsb_os', or the site an imported event comes from. */
  source: EventSource;
  /** Imported events: their page on the source site, for details and registration. */
  externalUrl: string | null;
  /** Shared events (CareerHub, blasts): who posted them. */
  postedBy: string | null;
  /** When sign-ups close, if whoever shared it gave a deadline. */
  signupDeadline: Date | null;
  /** The viewer starred it (saves.ts). */
  saved: boolean;
  /** Shared on /events/share: the student who shared it, or null. */
  sharedByName: string | null;
  lastImportedAt: Date | null;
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
    source: EventSource;
    external_url: string | null;
    posted_by: string | null;
    signup_deadline: Date | string | null;
    shared_by: number | null;
    last_imported_at: Date | string | null;
  }>(
    `select id, title, description, category, location, starts_at, ends_at, capacity, status, created_by, group_id,
            source, external_url, posted_by, signup_deadline, shared_by, last_imported_at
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
    source: row.source,
    externalUrl: row.external_url,
    postedBy: row.posted_by,
    saved: viewer
      ? (await db.query('select 1 from event_saves where user_id = $1 and event_id = $2', [viewer.id, row.id])).length > 0
      : false,
    signupDeadline: row.signup_deadline === null ? null : new Date(row.signup_deadline),
    sharedByName: row.shared_by === null ? null : ((await getUserNames(db, [row.shared_by])).get(row.shared_by) ?? null),
    lastImportedAt: row.last_imported_at === null ? null : new Date(row.last_imported_at),
    counts: summarize(event, signups),
    open: isEventOpen(event, now),
    mine: own
      ? { status: own.status, position: own.status === 'waitlist' ? waitlist.findIndex((s) => s.id === own.id) + 1 : null }
      : null,
    // Imported events are managed on their own site; admins can still remove them.
    canManage: !isImported(row.source) && canManageEvent(viewer, event),
    attendees,
  };
}

/**
 * The "Host group" choices on the event form: every group for admins, and
 * only the groups they lead for everyone else (issue #56). On edit, pass the
 * event's group as `current`: it stays in the list even if the viewer doesn't
 * lead it, so saving other changes never drops it. The server checks the
 * same rule again in mutations.ts.
 */
export async function listHostGroups(
  db: Db,
  viewer: Pick<User, 'id' | 'role'>,
  { current = null }: { current?: number | null } = {},
): Promise<Group[]> {
  if (viewer.role === 'admin') return listGroups(db);
  const led = await listGroupsLedBy(db, viewer.id);
  if (current === null || led.some((g) => g.id === current)) return led;
  const group = await getGroup(db, current);
  return group ? [...led, group].sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id) : led;
}

/** Help under "Host group" for group leaders, who only see the groups they lead. None for admins. */
export function hostGroupHelp(viewer: Pick<User, 'role'>, groups: Group[]): string | undefined {
  if (viewer.role === 'admin') return undefined;
  return groups.length > 0
    ? 'Only groups you lead are listed.'
    : "You don't lead any groups yet, so this event can't have a host group.";
}
