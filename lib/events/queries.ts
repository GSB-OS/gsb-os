// Read queries for the Events module. Every function takes the database as
// its first argument, so tests can pass an in-memory PGlite.

import { getGroup, getUserNames, type Db, type Group, type User } from './foundation.ts';
import { canCreateEvent, canManageEvent, canSeeAttendees, isEventOpen, summarize, waitlistInOrder } from './signups.js';
import { dayRange, pacificDate } from './calendar.js';
import type { Category } from './validation.js';
import { isImported, safeExternalUrl, type EventSource, type Origin } from './sources.js';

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
  /** Imported events: the event's page on its own site (https, its source's host), or null. */
  externalUrl: string | null;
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
  externalUrl: safeExternalUrl(r.source, r.external_url),
});

/** Rows per page or per view. */
export const PAGE_SIZES = Object.freeze({
  /** /events: 8 rows of the 3-column grid. */
  list: 24,
  /** Each section of My events. */
  mine: 24,
  /** Calendar month view (6 weeks shown). */
  calendarMonth: 300,
  /** Calendar week view. */
  calendarWeek: 150,
  /** Home dashboard: today and the next 7 days. */
  dashboard: 20,
  /** Highest ?page= accepted. */
  maxPage: 100,
});

/** One page of a list, and whether there's another after it. */
export type Page<T> = { items: T[]; page: number; pageSize: number; hasMore: boolean };

/** `?page=2` → 2. Anything else, or past PAGE_SIZES.maxPage, is page 1. */
export function parsePageParam(value: unknown): number {
  if (typeof value !== 'string' || !/^\d{1,3}$/.test(value)) return 1;
  const n = Number(value);
  return n >= 1 && n <= PAGE_SIZES.maxPage ? n : 1;
}

/**
 * Events with their counts, soonest first. `where` is a SQL condition on
 * events `e` using $1, $2, ... from `params`. Counts only: never names.
 * At most `limit` rows, after skipping `offset`.
 */
async function selectEvents(
  db: Db,
  where: string,
  params: unknown[],
  { limit, offset = 0 }: { limit: number; offset?: number },
): Promise<EventListItem[]> {
  const limitParam = `$${params.length + 1}`;
  const offsetParam = `$${params.length + 2}`;
  const rows = await db.query<ListRow>(
    `select e.id, e.title, e.category, e.location, e.starts_at, e.ends_at, e.capacity, e.status,
            e.source, e.external_url,
            count(s.id) filter (where s.status = 'going')::int as going,
            count(s.id) filter (where s.status = 'waitlist')::int as waitlist
       from events e
       left join event_signups s on s.event_id = e.id
      where ${where}
      group by e.id
      order by e.starts_at, e.id
      limit ${limitParam} offset ${offsetParam}`,
    [...params, limit, offset],
  );
  return rows.map(toListItem);
}

/** Page `page` (1-based) of `pageSize` events, reading one extra row to know if there's more. */
async function selectPage(
  db: Db,
  where: string,
  params: unknown[],
  { page, pageSize }: { page: number; pageSize: number },
): Promise<Page<EventListItem>> {
  const rows = await selectEvents(db, where, params, { limit: pageSize + 1, offset: (page - 1) * pageSize });
  return { items: rows.slice(0, pageSize), page, pageSize, hasMore: rows.length > pageSize };
}

/**
 * SQL for the source filter on parameter `$n`: 'groups' is events created in
 * GSB OS, 'stanford' is imported ones, null is both.
 */
const originCondition = (n: number) =>
  `($${n}::text is null or ($${n} = 'groups') = (e.source = 'gsb_os'))`;

/**
 * Events that haven't ended yet, optionally one category and one origin
 * only. Cancelled events stay in the list (shown as cancelled) so students
 * who planned to go find out.
 */
export function listUpcomingEventsPage(
  db: Db,
  {
    now,
    category = null,
    origin = null,
    page = 1,
    pageSize = PAGE_SIZES.list,
  }: { now: Date; category?: Category | null; origin?: Origin | null; page?: number; pageSize?: number },
): Promise<Page<EventListItem>> {
  return selectPage(
    db,
    `e.ends_at > $1 and ($2::text is null or e.category = $2) and ${originCondition(3)}`,
    [now, category, origin],
    { page, pageSize },
  );
}

/** The first page of listUpcomingEventsPage, as a plain list. */
export async function listUpcomingEvents(
  db: Db,
  options: { now: Date; category?: Category | null; origin?: Origin | null; pageSize?: number },
): Promise<EventListItem[]> {
  return (await listUpcomingEventsPage(db, options)).items;
}

/**
 * Events that start in [start, end), for the calendar: pass the bounds from
 * monthGridRange() or weekRange() in calendar.js. Cancelled events included,
 * so the calendar can show them as cancelled. Each event belongs to the
 * Pacific day it starts on (pacificDateKey).
 */
export async function listEventsInRangeCapped(
  db: Db,
  {
    start,
    end,
    category = null,
    origin = null,
    limit = PAGE_SIZES.calendarMonth,
  }: { start: Date; end: Date; category?: Category | null; origin?: Origin | null; limit?: number },
): Promise<{ items: EventListItem[]; limit: number; truncated: boolean }> {
  const page = await selectPage(
    db,
    `e.starts_at >= $1 and e.starts_at < $2 and ($3::text is null or e.category = $3) and ${originCondition(4)}`,
    [start, end, category, origin],
    { page: 1, pageSize: limit },
  );
  return { items: page.items, limit, truncated: page.hasMore };
}

/** listEventsInRangeCapped's events, as a plain list. */
export async function listEventsInRange(
  db: Db,
  options: { start: Date; end: Date; category?: Category | null; origin?: Origin | null; limit?: number },
): Promise<EventListItem[]> {
  return (await listEventsInRangeCapped(db, options)).items;
}

/**
 * For the home dashboard: today's events plus the next 7 days (Pacific),
 * scheduled only, soonest first, at most `limit`. Today's events that already
 * happened are included, so "Today" doesn't empty out over the afternoon.
 */
export function getUpcomingEvents(
  db: Db,
  { now = new Date(), limit = PAGE_SIZES.dashboard }: { now?: Date; limit?: number } = {},
): Promise<EventListItem[]> {
  const { start, end } = dayRange(pacificDate(now), 8);
  return selectEvents(db, "e.starts_at >= $1 and e.starts_at < $2 and e.status = 'scheduled'", [start, end], {
    limit,
  });
}

export type MyEvents = {
  going: EventListItem[];
  /** With the viewer's 1-based place in line. */
  waitlist: (EventListItem & { position: number })[];
  /** Events the viewer created; null for students, who can't create events. */
  organizing: EventListItem[] | null;
  /** The page shown in each section, and whether there's a next one. */
  pages: { going: PageInfo; waitlist: PageInfo; organizing: PageInfo | null };
};

export type PageInfo = Omit<Page<unknown>, 'items'>;
const info = <T,>({ items: _items, ...rest }: Page<T>): PageInfo => rest;

/** My events sections, for ?going=2, ?waitlisted=2 and ?organizing=2. */
export type MyEventsSection = 'going' | 'waitlist' | 'organizing';

const SIGNED_UP = (status: 'going' | 'waitlist') =>
  `e.ends_at > $2 and e.id in (select event_id from event_signups where user_id = $1 and status = '${status}')`;

/**
 * "My events": events the viewer is going to, waitlisted for, and (leaders
 * and admins) organizing, that haven't ended yet. Cancelled events stay, so
 * nobody finds out by an event silently disappearing. Each section is paged
 * separately (PAGE_SIZES.mine per page).
 */
export async function getMyEvents(
  db: Db,
  viewer: Pick<User, 'id' | 'role'>,
  {
    now,
    pages = {},
    pageSize = PAGE_SIZES.mine,
  }: { now: Date; pages?: Partial<Record<MyEventsSection, number>>; pageSize?: number },
): Promise<MyEvents> {
  const params = [viewer.id, now];
  const going = await selectPage(db, SIGNED_UP('going'), params, { page: pages.going ?? 1, pageSize });
  const waitlist = await selectPage(db, SIGNED_UP('waitlist'), params, { page: pages.waitlist ?? 1, pageSize });
  const organizing = canCreateEvent(viewer)
    ? await selectPage(db, 'e.created_by = $1 and e.ends_at > $2', params, { page: pages.organizing ?? 1, pageSize })
    : null;

  // Places in line, only for the waitlisted events on this page.
  const ids = waitlist.items.map((e) => e.id);
  const positions = ids.length
    ? await db.query<{ event_id: number; position: number }>(
        `select event_id, position from (
           select event_id, user_id,
                  (row_number() over (partition by event_id order by created_at, id))::int as position
             from event_signups
            where status = 'waitlist' and event_id = any($2)
         ) s
         where user_id = $1`,
        [viewer.id, ids],
      )
    : [];
  const positionOf = new Map(positions.map((p) => [p.event_id, p.position]));

  return {
    going: going.items,
    waitlist: waitlist.items.map((e) => ({ ...e, position: positionOf.get(e.id) ?? 0 })),
    organizing: organizing ? organizing.items : null,
    pages: { going: info(going), waitlist: info(waitlist), organizing: organizing ? info(organizing) : null },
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
    last_imported_at: Date | string | null;
  }>(
    `select id, title, description, category, location, starts_at, ends_at, capacity, status, created_by, group_id,
            source, external_url, last_imported_at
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
    externalUrl: safeExternalUrl(row.source, row.external_url),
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
