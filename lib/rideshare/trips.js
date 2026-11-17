// Join, leave, close and visibility rules for the Rideshare module.
//
// Pure functions, no database code. The server action loads the trip row
// (with `select ... for update`) and its members inside one transaction, asks
// these functions what to do, applies the answer, and commits. The row lock
// is what makes first-click-wins safe: two simultaneous joins for the last
// spot are run one after the other, and the second sees the trip as full.
// See docs/modules/rideshare.md ("Joining safely").

import { pacificDateKey } from './time.js';

/** @typedef {'open' | 'closed'} TripStatus */

/**
 * The fields of a trip these rules need.
 * @typedef {{
 *   id: number,
 *   organizerId: number,
 *   destination: string,
 *   departAt: Date,
 *   flexMinutes: number | null,
 *   maxPeople: number,
 *   status: TripStatus,
 * }} TripState
 */

/** @typedef {{ userId: number, joinedAt: Date }} Member */

/**
 * Why an action isn't allowed. Map to text with `MESSAGES`.
 * @typedef {'closed' | 'departed' | 'full' | 'already_member' | 'not_member' | 'organizer_leave' | 'not_organizer' | 'already_closed'} Reason
 */

/**
 * Friendly text for each `Reason`, following design-system/voice-and-writing.md.
 * On screen a trip is a "ride" and spots are "seats" (the "Words we use"
 * table); the code and tables keep the name `trips`.
 */
export const MESSAGES = Object.freeze({
  closed: 'This ride is closed, so no one else can join.',
  departed: 'This ride has already left.',
  full: 'This ride is full. Post your own ride and others can join you.',
  already_member: "You're already in this ride. It's on your My rides page.",
  not_member: "You're not in this ride.",
  organizer_leave: "You posted this ride, so you can't leave. Close the ride instead.",
  not_organizer: 'Only the person who posted this ride can close it.',
  already_closed: 'This ride is already closed.',
});

/** Confirmation text shown after an action succeeds. */
export const DONE = Object.freeze({
  posted: "Ride posted. It's on your My rides page.",
  joined: "You're in. Riders in this ride can now see your Stanford email.",
  left: 'You left the ride.',
  closed: 'Ride closed. Riders can no longer join.',
});

/**
 * @param {Pick<TripState, 'departAt'>} trip
 * @param {Date} now
 */
export function hasDeparted(trip, now) {
  return trip.departAt.getTime() <= now.getTime();
}

/**
 * Seats left. The organizer is a member, so a new trip with max 4 has 3.
 * @param {Pick<TripState, 'maxPeople'>} trip
 * @param {Member[]} members
 */
export function seatsLeft(trip, members) {
  return Math.max(0, trip.maxPeople - members.length);
}

/**
 * Seats line for a ride card, e.g. "2 of 4 seats left" or "Full".
 * @param {Pick<TripState, 'maxPeople'>} trip
 * @param {Member[]} members
 */
export function seatsLabel(trip, members) {
  return seatsText(members.length, trip.maxPeople);
}

/**
 * The same line from counts, for lists that only have a member count.
 * @param {number} memberCount
 * @param {number} maxPeople
 */
export function seatsText(memberCount, maxPeople) {
  const left = Math.max(0, maxPeople - memberCount);
  return left === 0 ? 'Full' : `${left} of ${maxPeople} ${maxPeople === 1 ? 'seat' : 'seats'} left`;
}

/**
 * @param {Pick<TripState, 'maxPeople'>} trip
 * @param {Member[]} members
 */
export function isFull(trip, members) {
  return seatsLeft(trip, members) === 0;
}

/**
 * @param {Member[]} members
 * @param {number} userId
 */
export function isMember(members, userId) {
  return members.some((m) => m.userId === userId);
}

/**
 * Decide a join. First click wins: no approval step. Call inside the
 * transaction that holds the trip row lock.
 * @param {TripState} trip
 * @param {Member[]} members
 * @param {number} userId
 * @param {Date} now
 * @returns {{ ok: true } | { ok: false, reason: 'closed' | 'departed' | 'full' | 'already_member' }}
 */
export function decideJoin(trip, members, userId, now) {
  if (isMember(members, userId)) return { ok: false, reason: 'already_member' };
  if (trip.status === 'closed') return { ok: false, reason: 'closed' };
  if (hasDeparted(trip, now)) return { ok: false, reason: 'departed' };
  if (isFull(trip, members)) return { ok: false, reason: 'full' };
  return { ok: true };
}

/**
 * Decide a leave. Members can leave until departure; the organizer closes the
 * trip instead.
 * @param {TripState} trip
 * @param {Member[]} members
 * @param {number} userId
 * @param {Date} now
 * @returns {{ ok: true } | { ok: false, reason: 'not_member' | 'organizer_leave' | 'departed' }}
 */
export function decideLeave(trip, members, userId, now) {
  if (userId === trip.organizerId) return { ok: false, reason: 'organizer_leave' };
  if (!isMember(members, userId)) return { ok: false, reason: 'not_member' };
  if (hasDeparted(trip, now)) return { ok: false, reason: 'departed' };
  return { ok: true };
}

/**
 * Only the organizer can close a trip (booked or full). Closed trips stay
 * visible to members but accept no one new.
 * @param {TripState} trip
 * @param {number} userId
 * @returns {{ ok: true } | { ok: false, reason: 'not_organizer' | 'already_closed' }}
 */
export function decideClose(trip, userId) {
  if (userId !== trip.organizerId) return { ok: false, reason: 'not_organizer' };
  if (trip.status === 'closed') return { ok: false, reason: 'already_closed' };
  return { ok: true };
}

/**
 * Members' names and Stanford emails are shown only to members of the same
 * trip, so they can coordinate.
 * @param {Member[]} members
 * @param {number} viewerId
 */
export function canSeeMemberDetails(members, viewerId) {
  return isMember(members, viewerId);
}

/**
 * A rider's flight is shown only to that rider and the organizer, never to
 * the other riders (security audit SA-20): joining a ride shouldn't reveal
 * when classmates are away.
 * @param {number} viewerId
 * @param {Pick<TripState, 'organizerId'>} trip
 * @param {number} riderId whose flight it is
 */
export function canSeeFlight(viewerId, trip, riderId) {
  return viewerId === riderId || viewerId === trip.organizerId;
}

/** @typedef {'sfo' | 'sjc' | 'oak' | 'sf' | 'tahoe' | 'other'} DestinationKey */

/** Browse filters, in display order, with their labels. */
export const DESTINATION_FILTERS = Object.freeze(
  /** @type {{ key: DestinationKey, label: string }[]} */ ([
    { key: 'sfo', label: 'SFO' },
    { key: 'sjc', label: 'SJC' },
    { key: 'oak', label: 'OAK' },
    { key: 'sf', label: 'San Francisco' },
    { key: 'tahoe', label: 'Tahoe' },
    { key: 'other', label: 'Other' },
  ]),
);

const PLACE_KEYS = new Map([
  ['sfo', 'sfo'], ['sfo airport', 'sfo'], ['san francisco airport', 'sfo'], ['san francisco international airport', 'sfo'],
  ['sjc', 'sjc'], ['sjc airport', 'sjc'], ['san jose airport', 'sjc'],
  ['oak', 'oak'], ['oak airport', 'oak'], ['oakland airport', 'oak'],
  ['san francisco', 'sf'], ['sf', 'sf'], ['downtown sf', 'sf'], ['downtown san francisco', 'sf'], ['the city', 'sf'],
  ['tahoe', 'tahoe'], ['lake tahoe', 'tahoe'], ['south lake tahoe', 'tahoe'], ['north lake tahoe', 'tahoe'],
]);

/**
 * Which browse filter a ride falls under. Airport rides go under their
 * airport in both directions, so "SFO" shows rides to and from SFO.
 * @param {string} destination
 * @param {string | null} airport 'SFO' | 'SJC' | 'OAK' | null
 * @returns {DestinationKey}
 */
export function destinationKey(destination, airport) {
  if (airport) return /** @type {DestinationKey} */ (airport.toLowerCase());
  return /** @type {DestinationKey} */ (PLACE_KEYS.get(normalizeDestination(destination)) ?? 'other');
}

/**
 * The ?to= filter from the URL, or null for all destinations.
 * @param {unknown} value
 * @returns {DestinationKey | null}
 */
export function parseDestinationParam(value) {
  return DESTINATION_FILTERS.some((f) => f.key === value) ? /** @type {DestinationKey} */ (value) : null;
}

/**
 * Past trips are hidden from browse. Closed trips stay listed (marked
 * closed) until they leave, so people can see the trip already exists.
 * @param {Pick<TripState, 'departAt'>} trip
 * @param {Date} now
 */
export function isVisibleInBrowse(trip, now) {
  return !hasDeparted(trip, now);
}

/**
 * Browse feed: upcoming trips sorted by departure and grouped by Pacific day.
 * @template {Pick<TripState, 'departAt'>} T
 * @param {T[]} trips
 * @param {Date} now
 * @returns {{ date: string, trips: T[] }[]}
 */
export function groupByDay(trips, now) {
  /** @type {Map<string, T[]>} */
  const days = new Map();
  const upcoming = trips
    .filter((t) => isVisibleInBrowse(t, now))
    .sort((a, b) => a.departAt.getTime() - b.departAt.getTime());
  for (const trip of upcoming) {
    const key = pacificDateKey(trip.departAt);
    const list = days.get(key) ?? [];
    list.push(trip);
    days.set(key, list);
  }
  return [...days].map(([date, list]) => ({ date, trips: list }));
}

/** How far apart two trips can leave and still count as "near that time". */
export const SIMILAR_WINDOW_MINUTES = 90;

/**
 * Trips someone posting could join instead ("Join one instead?"): open, not
 * full, not departed, same destination, and leaving within the window
 * (widened by the existing trip's flexibility). Closest time first.
 *
 * `trips` carries each trip's member count, as the server query returns it.
 * @template {TripState & { memberCount: number }} T
 * @param {T[]} trips
 * @param {{ destination: string, departAt: Date }} draft
 * @param {Date} now
 * @param {{ windowMinutes?: number, excludeUserId?: number }} [options]
 *   `excludeUserId` drops trips that person organizes.
 * @returns {T[]}
 */
export function similarTrips(trips, draft, now, { windowMinutes = SIMILAR_WINDOW_MINUTES, excludeUserId } = {}) {
  const dest = normalizeDestination(draft.destination);
  const at = draft.departAt.getTime();
  const gap = (/** @type {T} */ t) => Math.abs(t.departAt.getTime() - at);
  return trips
    .filter(
      (t) =>
        t.status === 'open' &&
        !hasDeparted(t, now) &&
        t.memberCount < t.maxPeople &&
        t.organizerId !== excludeUserId &&
        normalizeDestination(t.destination) === dest &&
        gap(t) <= (windowMinutes + (t.flexMinutes ?? 0)) * 60 * 1000,
    )
    .sort((a, b) => gap(a) - gap(b));
}

/**
 * Case- and space-insensitive destination match ("sfo " matches "SFO").
 * @param {string} destination
 */
export function normalizeDestination(destination) {
  return destination.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Per-person share of an estimated fare, in cents, rounded up to a whole
 * dollar (prices are shown as "$40", never "$40.00"). Rounding up means the
 * shares never add up to less than the fare. Display only; GSB OS handles no
 * payments.
 * @param {number | null} totalCents
 * @param {number} people
 * @returns {number | null}
 */
export function farePerPerson(totalCents, people) {
  if (totalCents === null || people < 1) return null;
  return Math.ceil(totalCents / people / 100) * 100;
}

/**
 * Fare line for a ride card, e.g. "About $80 total · $20 each with 4 people".
 * Splits by the current number of members, and mentions the full-ride price
 * when it's lower.
 * @param {number | null} totalCents
 * @param {number} memberCount
 * @param {number} maxPeople
 * @returns {string | null}
 */
export function fareSummary(totalCents, memberCount, maxPeople) {
  if (totalCents === null || memberCount < 1) return null;
  const now = farePerPerson(totalCents, memberCount);
  const full = farePerPerson(totalCents, maxPeople);
  let text = `About ${dollars(totalCents)} total · ${dollars(now ?? totalCents)} each with ${memberCount} ${memberCount === 1 ? 'person' : 'people'}`;
  if (full !== null && now !== null && full < now) text += `, ${dollars(full)} if full`;
  return text;
}

/**
 * Whole dollars in the design system's price format: "$40", "$1,200".
 * @param {number} cents
 */
export function dollars(cents) {
  return `$${Math.round(cents / 100).toLocaleString('en-US')}`;
}
