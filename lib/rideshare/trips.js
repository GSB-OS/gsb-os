// Join, leave, close and visibility rules for the Rideshare module.
//
// Pure functions, no database code. The server action loads the trip row
// (with `select ... for update`) and its members inside one transaction, asks
// these functions what to do, applies the answer, and commits. The row lock
// is what makes first-click-wins safe: two simultaneous joins for the last
// spot are run one after the other, and the second sees the trip as full.
// See docs/modules/rideshare.md ("Joining safely").
//
// Joining has no approval step, so joining on its own reveals very little
// (SA-20, issue #60). Other riders' names and emails wait until the
// organizer closes the ride, flight details stay with the organizer and the
// rider who added them, joins are rate limited, and every join and leave is
// returned as an activity event for the organizer's log.

import { pacificDateKey, formatPacificDateTime } from './time.js';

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
 * One join or leave. `decideJoin` and `decideLeave` return the event to save
 * with the membership change, so the organizer can see who came and went and
 * the join limits below have a history to count. See "Join limits and
 * activity" in docs/modules/rideshare.md for the table it needs.
 * @typedef {{ kind: 'joined' | 'left', tripId: number, userId: number, at: Date }} ActivityEvent
 */

/**
 * Why an action isn't allowed. Map to text with `messageFor`.
 * @typedef {'closed' | 'departed' | 'full' | 'already_member' | 'join_limit' | 'rejoin_too_soon' | 'not_member' | 'organizer_leave' | 'not_organizer' | 'already_closed'} Reason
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
  join_limit: "You've joined 5 rides in the last 24 hours.",
  rejoin_too_soon: 'You left this ride less than an hour ago.',
  not_member: "You're not in this ride.",
  organizer_leave: "You posted this ride, so you can't leave. Close the ride instead.",
  not_organizer: 'Only the person who posted this ride can close it.',
  already_closed: 'This ride is already closed.',
});

/** Confirmation text shown after an action succeeds. */
export const DONE = Object.freeze({
  posted: "Ride posted. It's on your My rides page.",
  joined: "You're in. The person who posted this ride can now see your Stanford email, and other riders will once it's closed.",
  left: 'You left the ride.',
  closed: "Ride closed. No one new can join, and riders can now see each other's Stanford emails.",
});

/**
 * Text for a refused action. Join limits add when to try again, in the
 * design system's date and time format.
 * @param {{ reason: Reason, retryAt?: Date }} decision
 * @returns {string}
 */
export function messageFor(decision) {
  const text = MESSAGES[decision.reason];
  return decision.retryAt ? `${text} Try again after ${formatPacificDateTime(decision.retryAt)}.` : text;
}

/**
 * Join limits. Each student can join at most `maxJoins` rides in any
 * `windowHours` hours, and can't rejoin a ride they left until
 * `rejoinAfterMinutes` have passed. Leaving doesn't give a join back. These
 * stop someone from joining and leaving every ride to collect who is flying
 * where and when.
 */
export const JOIN_LIMITS = Object.freeze({ maxJoins: 5, windowHours: 24, rejoinAfterMinutes: 60 });

const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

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
  const left = seatsLeft(trip, members);
  return left === 0 ? 'Full' : `${left} of ${trip.maxPeople} ${trip.maxPeople === 1 ? 'seat' : 'seats'} left`;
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
 * Check the join limits against the student's recent activity.
 *
 * `history` is that student's own activity events from at least the last
 * `JOIN_LIMITS.windowHours` hours, across all rides. Events for other
 * students are ignored. When refused, `retryAt` is the first moment the join
 * would be allowed.
 * @param {ActivityEvent[]} history
 * @param {number} tripId
 * @param {number} userId
 * @param {Date} now
 * @returns {{ ok: true } | { ok: false, reason: 'join_limit' | 'rejoin_too_soon', retryAt: Date }}
 */
export function checkJoinLimits(history, tripId, userId, now) {
  const t = now.getTime();
  const mine = history.filter((e) => e.userId === userId);

  const rejoinMs = JOIN_LIMITS.rejoinAfterMinutes * MINUTE_MS;
  const lastLeft = mine
    .filter((e) => e.kind === 'left' && e.tripId === tripId && t - e.at.getTime() < rejoinMs)
    .reduce((max, e) => Math.max(max, e.at.getTime()), -Infinity);
  if (lastLeft > -Infinity) return { ok: false, reason: 'rejoin_too_soon', retryAt: new Date(lastLeft + rejoinMs) };

  const windowMs = JOIN_LIMITS.windowHours * HOUR_MS;
  const recentJoins = mine
    .filter((e) => e.kind === 'joined' && t - e.at.getTime() < windowMs)
    .map((e) => e.at.getTime())
    .sort((a, b) => a - b);
  if (recentJoins.length >= JOIN_LIMITS.maxJoins) {
    // A join frees up once it's older than the window. Enough of the oldest
    // must age out to bring the count back under the limit.
    const freesUp = recentJoins[recentJoins.length - JOIN_LIMITS.maxJoins];
    return { ok: false, reason: 'join_limit', retryAt: new Date(freesUp + windowMs) };
  }
  return { ok: true };
}

/**
 * Decide a join. First click wins, with no approval step. Call inside the
 * transaction that holds the trip row lock. `history` is the joining
 * student's recent activity (see `checkJoinLimits`). It's required, so a
 * caller can't skip the join limits by leaving it out.
 *
 * On success, save the returned `activity` event with the membership.
 * @param {TripState} trip
 * @param {Member[]} members
 * @param {number} userId
 * @param {Date} now
 * @param {ActivityEvent[]} history
 * @returns {{ ok: true, activity: ActivityEvent } | { ok: false, reason: 'closed' | 'departed' | 'full' | 'already_member' } | { ok: false, reason: 'join_limit' | 'rejoin_too_soon', retryAt: Date }}
 */
export function decideJoin(trip, members, userId, now, history) {
  if (isMember(members, userId)) return { ok: false, reason: 'already_member' };
  if (trip.status === 'closed') return { ok: false, reason: 'closed' };
  if (hasDeparted(trip, now)) return { ok: false, reason: 'departed' };
  if (isFull(trip, members)) return { ok: false, reason: 'full' };
  const limits = checkJoinLimits(history, trip.id, userId, now);
  if (!limits.ok) return limits;
  return { ok: true, activity: { kind: 'joined', tripId: trip.id, userId, at: now } };
}

/**
 * Decide a leave. Members can leave until departure. The organizer closes the
 * trip instead. On success, save the returned `activity` event with the
 * delete.
 * @param {TripState} trip
 * @param {Member[]} members
 * @param {number} userId
 * @param {Date} now
 * @returns {{ ok: true, activity: ActivityEvent } | { ok: false, reason: 'not_member' | 'organizer_leave' | 'departed' }}
 */
export function decideLeave(trip, members, userId, now) {
  if (userId === trip.organizerId) return { ok: false, reason: 'organizer_leave' };
  if (!isMember(members, userId)) return { ok: false, reason: 'not_member' };
  if (hasDeparted(trip, now)) return { ok: false, reason: 'departed' };
  return { ok: true, activity: { kind: 'left', tripId: trip.id, userId, at: now } };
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
 * What one viewer may see about one member of a trip.
 *
 * Joining is first click wins with no approval, so being a member doesn't by
 * itself earn a look at the other riders (SA-20). The rule:
 *
 * - Flight number and date are seen by the organizer and by the rider who
 *   added them. Other riders never see them, even after the ride is closed.
 * - Names and Stanford emails are seen by the organizer and by each rider for
 *   their own entry. Other riders see them once the organizer closes the
 *   ride. Closing is the organizer saying "this is the group", so it works as
 *   the approval step joining doesn't have. Until then the organizer, who
 *   sees every rider's email, is the one who gets in touch.
 * - People outside the trip see nothing here. The ride card already shows the
 *   poster's first name and the seats left.
 *
 * @param {Pick<TripState, 'organizerId' | 'status'>} trip
 * @param {Pick<Member, 'userId'>[]} members
 * @param {number} viewerId
 * @param {number} memberId
 * @returns {{ contact: boolean, flight: boolean }}
 */
export function memberVisibility(trip, members, viewerId, memberId) {
  const inTrip = (/** @type {number} */ id) => id === trip.organizerId || members.some((m) => m.userId === id);
  if (!inTrip(viewerId) || !inTrip(memberId)) return { contact: false, flight: false };
  if (viewerId === memberId || viewerId === trip.organizerId) return { contact: true, flight: true };
  return { contact: trip.status === 'closed', flight: false };
}

/**
 * Member rows as one viewer may see them, with hidden fields set to null.
 * Run rows through this on the server before they reach a page, so hidden
 * details never leave the server. People outside the trip get an empty list.
 * `userId` is hidden along with the name, so a hidden rider can't be matched
 * across rides.
 * @param {Pick<TripState, 'organizerId' | 'status'>} trip
 * @param {{ userId: number, name: string, email: string, flightNumber: string | null, flightDate: string | null }[]} rows
 * @param {number} viewerId
 */
export function membersForViewer(trip, rows, viewerId) {
  if (viewerId !== trip.organizerId && !rows.some((r) => r.userId === viewerId)) return [];
  return rows.map((r) => {
    const see = memberVisibility(trip, rows, viewerId, r.userId);
    return {
      userId: see.contact ? r.userId : null,
      isYou: r.userId === viewerId,
      isOrganizer: r.userId === trip.organizerId,
      name: see.contact ? r.name : null,
      email: see.contact ? r.email : null,
      flightNumber: see.flight ? r.flightNumber : null,
      flightDate: see.flight ? r.flightDate : null,
    };
  });
}

/**
 * The organizer's activity log for one ride: who joined and who left, newest
 * first. Everyone else gets an empty list.
 * @param {Pick<TripState, 'id' | 'organizerId'>} trip
 * @param {ActivityEvent[]} events
 * @param {number} viewerId
 * @returns {ActivityEvent[]}
 */
export function activityForOrganizer(trip, events, viewerId) {
  if (viewerId !== trip.organizerId) return [];
  return events.filter((e) => e.tripId === trip.id).sort((a, b) => b.at.getTime() - a.at.getTime());
}

/**
 * One line of the organizer's activity log, e.g.
 * "Bruno T. joined · Thu, Nov 12 · 6:00 pm".
 * @param {ActivityEvent} event
 * @param {string} name The rider's name as the page shows it.
 */
export function activityLabel(event, name) {
  return `${name} ${event.kind} · ${formatPacificDateTime(event.at)}`;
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
  if (totalCents === null) return null;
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
