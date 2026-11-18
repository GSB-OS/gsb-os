// Everything that reads or changes Rideshare data: post, join, leave, close,
// flight details, the browse feed, a ride's page and My rides.
//
// Each function takes the database and the viewer explicitly, so the server
// actions in actions.ts stay thin and the tests can run these against PGlite
// (same pattern as lib/events/mutations.ts). Rules come from trips.js,
// validation.js and limits.js; this file applies them.
//
// Join, leave, close and flight saves run in one transaction that first locks
// the trip row (select ... for update). Two students racing for the last seat
// are then handled one after the other, so a ride can never be overfilled.
//
// What students type is encrypted with crypto.ts before it's written and
// decrypted only for people allowed to see it. Members' emails and flights
// are loaded only when the viewer may see them (trips.js: canSeeMemberDetails,
// canSeeFlight), never sent to the page and hidden there.

import { decrypt, DecryptError, encrypt, needsReencrypt } from './crypto.ts';
import { getContactEmails, getUserNames, type Db, type User } from './foundation.ts';
import { joinProblem, postProblem, RIDE_LIMITS } from './limits.js';
import {
  canSeeFlight,
  canSeeMemberDetails,
  decideClose,
  decideJoin,
  decideLeave,
  destinationKey,
  hasDeparted,
  MESSAGES,
  similarTrips,
  SIMILAR_WINDOW_MINUTES,
  type DestinationKey,
  type TripState,
} from './trips.js';
import { LIMITS, validateFlight, validateTrip, type TripInput } from './validation.js';

export type Viewer = Pick<User, 'id' | 'role'> | null;

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

/** Text for every reason a change is refused, per voice-and-writing.md. */
export const REFUSALS = Object.freeze({
  ...MESSAGES,
  not_signed_in: 'Sign in to use Rideshare.',
  not_found: "We couldn't find that ride. It may have been removed.",
  flight_not_airport: 'Flight details are only for airport rides.',
});
export type Refusal = keyof typeof REFUSALS;

/** True when the id from a URL or form is a positive whole number. */
export function parseRideId(value: unknown): number | null {
  const s = typeof value === 'string' ? value : '';
  if (!/^[1-9]\d{0,9}$/.test(s)) return null;
  const n = Number(s);
  return n <= 2147483647 ? n : null;
}

// --- Row shapes ---------------------------------------------------------------

type TripRow = {
  id: number;
  organizer_id: number;
  destination_key: DestinationKey;
  airport: 'SFO' | 'SJC' | 'OAK' | null;
  direction: 'to_airport' | 'from_airport' | null;
  depart_at: Date | string;
  flex_minutes: number | null;
  max_people: number;
  transport: 'rideshare' | 'own_car' | null;
  status: 'open' | 'closed';
  destination_enc: string;
  origin_area_enc: string;
  notes_enc: string | null;
  fare_enc: string | null;
};

const TRIP_COLUMNS = `t.id, t.organizer_id, t.destination_key, t.airport, t.direction, t.depart_at, t.flex_minutes,
  t.max_people, t.transport, t.status, t.destination_enc, t.origin_area_enc, t.notes_enc, t.fare_enc`;

/** One ride as a card in a grid: everything any signed-in student may see. */
export type RideCard = {
  id: number;
  organizerId: number;
  /** "Sam R." for people outside the ride; members see full names on the ride page. */
  organizerName: string;
  destination: string;
  destinationKey: DestinationKey;
  originArea: string;
  airport: TripRow['airport'];
  direction: TripRow['direction'];
  departAt: Date;
  flexMinutes: number | null;
  maxPeople: number;
  memberCount: number;
  transport: TripRow['transport'];
  status: 'open' | 'closed';
  estTotalFareCents: number | null;
  /** The viewer's relation to the ride. */
  mine: 'organizer' | 'member' | null;
};

/** A rider as shown on the ride page to other members. */
export type Rider = {
  userId: number;
  name: string;
  email: string;
  isOrganizer: boolean;
  /**
   * For the rider themself and the organizer: their flight and terminal, or
   * null if nothing was added. 'hidden' for everyone else, added or not.
   */
  flight: Flight | 'hidden' | null;
};

/** A rider's own flight details; any part can be missing (a terminal alone is fine). */
export type Flight = { number: string | null; date: string | null; terminal: string | null };

export type RideDetail = RideCard & {
  notes: string | null;
  /** Members only. Null for everyone else, who see counts instead. */
  riders: Rider[] | null;
  /** The organizer only: who joined and left, newest first. */
  activity: { name: string; action: 'joined' | 'left'; at: Date }[] | null;
  joinedAt: Date | null;
  /** Whether the viewer could join now, and if not why (trips.js decideJoin, with the real members). */
  join: { ok: true } | { ok: false; reason: 'closed' | 'departed' | 'full' | 'already_member' };
};

function shortName(name: string): string {
  const [first, ...rest] = name.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last[0]}.` : first;
}

function toState(r: TripRow): TripState {
  return {
    id: r.id,
    organizerId: r.organizer_id,
    destination: '',
    departAt: new Date(r.depart_at),
    flexMinutes: r.flex_minutes,
    maxPeople: r.max_people,
    status: r.status,
  };
}

function toCard(r: TripRow & { member_count: number }, names: Map<number, string>, viewer: Viewer, isMember: boolean): RideCard {
  const owner = r.organizer_id;
  const fare = decrypt(r.fare_enc, 'fare', owner, r.id);
  return {
    id: r.id,
    organizerId: owner,
    organizerName: shortName(names.get(owner) ?? 'A classmate'),
    destination: decrypt(r.destination_enc, 'destination', owner, r.id) ?? '',
    destinationKey: r.destination_key,
    originArea: decrypt(r.origin_area_enc, 'origin_area', owner, r.id) ?? '',
    airport: r.airport,
    direction: r.direction,
    departAt: new Date(r.depart_at),
    flexMinutes: r.flex_minutes,
    maxPeople: r.max_people,
    memberCount: Number(r.member_count),
    transport: r.transport,
    status: r.status,
    estTotalFareCents: fare === null ? null : Number(fare),
    mine: viewer && owner === viewer.id ? 'organizer' : isMember ? 'member' : null,
  };
}

async function cardsFor(db: Db, rows: (TripRow & { member_count: number })[], viewer: Viewer): Promise<RideCard[]> {
  if (rows.length === 0) return [];
  const names = await getUserNames(db, [...new Set(rows.map((r) => r.organizer_id))]);
  const memberOf = viewer
    ? new Set(
        (
          await db.query<{ trip_id: number }>(
            'select trip_id from trip_members where user_id = $1 and trip_id = any($2)',
            [viewer.id, rows.map((r) => r.id)],
          )
        ).map((r) => r.trip_id),
      )
    : new Set<number>();
  // One unreadable row (a missing or rotated key) shouldn't take the whole
  // feed down for everyone (audit RS-05): log it and leave that ride out.
  return rows.flatMap((r) => {
    try {
      return [toCard(r, names, viewer, memberOf.has(r.id))];
    } catch (e) {
      if (!(e instanceof DecryptError)) throw e;
      console.error(`Rideshare: can't decrypt ride ${r.id}, leaving it out.`, e.message);
      return [];
    }
  });
}

/**
 * Serializes one student's posts and joins (audit RS-03), so parallel
 * requests can't each read the old count and all get past a limit. Held until
 * the transaction ends. Different students don't wait for each other.
 */
async function lockStudent(tx: Db, userId: number): Promise<void> {
  await tx.query("select pg_advisory_xact_lock(hashtext('gsb-os/rideshare'), $1)", [userId]);
}

const MEMBER_COUNT = '(select count(*) from trip_members m where m.trip_id = t.id)::int as member_count';

// --- Reading ------------------------------------------------------------------

/** The browse feed: upcoming rides (open and closed), soonest first, optionally one destination. */
export async function listUpcomingRides(
  db: Db,
  viewer: Viewer,
  { now, to }: { now: Date; to: DestinationKey | null },
): Promise<RideCard[]> {
  if (!viewer) return [];
  const until = new Date(now.getTime() + RIDE_LIMITS.browseDaysAhead * DAY_MS);
  const rows = await db.query<TripRow & { member_count: number }>(
    `select ${TRIP_COLUMNS}, ${MEMBER_COUNT} from trips t
     where t.depart_at > $1 and t.depart_at <= $2 and ($3::text is null or t.destination_key = $3)
     order by t.depart_at, t.id limit $4`,
    [now, until, to, RIDE_LIMITS.browseMax],
  );
  return cardsFor(db, rows, viewer);
}

/** A ride's page. Null if it doesn't exist or nobody is signed in. */
export async function getRideDetail(db: Db, viewer: Viewer, id: number, { now = new Date() }: { now?: Date } = {}): Promise<RideDetail | null> {
  if (!viewer) return null;
  const rows = await db.query<TripRow & { member_count: number }>(
    `select ${TRIP_COLUMNS}, ${MEMBER_COUNT} from trips t where t.id = $1`,
    [id],
  );
  const r = rows[0];
  if (!r) return null;
  const memberRows = await db.query<{ user_id: number; joined_at: Date | string; flight_enc: string | null }>(
    'select user_id, joined_at, flight_enc from trip_members where trip_id = $1 order by joined_at, user_id',
    [id],
  );
  const members = memberRows.map((m) => ({ userId: m.user_id, joinedAt: new Date(m.joined_at) }));
  const isMember = canSeeMemberDetails(members, viewer.id);
  // Rides that left more than a day ago are only for the people who were in
  // them (audit RS-09): sequential ids shouldn't let anyone browse old trips.
  if (!isMember && now.getTime() - new Date(r.depart_at).getTime() > DAY_MS) return null;
  const [card] = await cardsFor(db, [r], viewer);
  const state = toState(r);

  let riders: Rider[] | null = null;
  if (isMember) {
    const memberIds = memberRows.map((m) => m.user_id);
    const [names, emails] = await Promise.all([getUserNames(db, memberIds), getContactEmails(db, memberIds)]);
    riders = memberRows.map((m) => {
      // 'hidden' whether or not they added one, so other riders can't tell who has a flight.
      let flight: Rider['flight'] = 'hidden';
      if (canSeeFlight(viewer.id, state, m.user_id)) {
        flight = m.flight_enc === null
          ? null
          : readFlight(decrypt(m.flight_enc, 'flight', m.user_id, r.id));
      }
      return {
        userId: m.user_id,
        name: names.get(m.user_id) ?? 'A classmate',
        email: emails.get(m.user_id) ?? '',
        isOrganizer: m.user_id === r.organizer_id,
        flight,
      };
    });
  }

  let activity: RideDetail['activity'] = null;
  if (viewer.id === r.organizer_id) {
    const log = await db.query<{ user_id: number; action: 'joined' | 'left'; at: Date | string }>(
      'select user_id, action, at from trip_activity where trip_id = $1 order by at desc, id desc limit 50',
      [id],
    );
    const names = await getUserNames(db, [...new Set(log.map((l) => l.user_id))]);
    activity = log.map((l) => ({ name: shortName(names.get(l.user_id) ?? 'A classmate'), action: l.action, at: new Date(l.at) }));
  }

  return {
    ...card,
    // Notes are part of the listing (screened for contact details when posted), so every signed-in student sees them.
    notes: decrypt(r.notes_enc, 'notes', r.organizer_id, r.id),
    riders,
    activity,
    joinedAt: members.find((m) => m.userId === viewer.id)?.joinedAt ?? null,
    join: decideJoin(state, members, viewer.id, now),
  };
}

export type MyRides = { posted: RideCard[]; joined: RideCard[]; past: RideCard[] };

/** My rides: upcoming rides I posted, upcoming rides I joined, and recent past ones. */
export async function getMyRides(db: Db, viewer: Viewer, { now }: { now: Date }): Promise<MyRides> {
  if (!viewer) return { posted: [], joined: [], past: [] };
  const rows = await db.query<TripRow & { member_count: number }>(
    `select ${TRIP_COLUMNS}, ${MEMBER_COUNT} from trips t
     join trip_members me on me.trip_id = t.id and me.user_id = $1
     where t.depart_at > $2::timestamptz - interval '90 days'
     order by t.depart_at, t.id`,
    [viewer.id, now],
  );
  const cards = await cardsFor(db, rows, viewer);
  const past = cards.filter((c) => hasDeparted(c, now)).reverse().slice(0, RIDE_LIMITS.pastMax);
  const upcoming = cards.filter((c) => !hasDeparted(c, now));
  return {
    posted: upcoming.filter((c) => c.mine === 'organizer'),
    joined: upcoming.filter((c) => c.mine === 'member'),
    past,
  };
}

/**
 * Open rides someone posting this draft could join instead ("Join one
 * instead?"): same destination filter (and, for "other" places, the same
 * place), not full, leaving near that time. Not the viewer's own rides.
 */
export async function findSimilarRides(
  db: Db,
  viewer: Viewer,
  draft: { destination: string; airport: string | null; departAt: Date },
  { now }: { now: Date },
): Promise<RideCard[]> {
  if (!viewer) return [];
  const key = destinationKey(draft.destination, draft.airport);
  const reach = (SIMILAR_WINDOW_MINUTES + LIMITS.flexMax) * MINUTE_MS;
  const rows = await db.query<TripRow & { member_count: number }>(
    `select ${TRIP_COLUMNS}, ${MEMBER_COUNT} from trips t
     where t.destination_key = $1 and t.status = 'open' and t.depart_at > $2
       and t.depart_at between $3 and $4 and t.organizer_id <> $5
     order by t.depart_at limit 50`,
    [key, now, new Date(draft.departAt.getTime() - reach), new Date(draft.departAt.getTime() + reach), viewer.id],
  );
  const cards = await cardsFor(db, rows, viewer);
  // Preset places match on their filter; "other" places on the place itself.
  const match = (c: RideCard) => (key === 'other' ? c.destination : key);
  const byId = new Map(cards.map((c) => [c.id, c]));
  const candidates = cards
    .filter((c) => c.mine === null)
    .map((c) => ({ ...c, destination: match(c) }));
  return similarTrips(candidates, { destination: key === 'other' ? draft.destination : key, departAt: draft.departAt }, now, {
    excludeUserId: viewer.id,
  }).map((c) => byId.get(c.id)!);
}

// --- Posting --------------------------------------------------------------------

export type FieldErrors = Partial<Record<keyof TripInput, string>>;

export type CreateResult =
  | { ok: true; id: number }
  | { ok: false; errors: FieldErrors }
  | { ok: false; refusal: 'not_signed_in' }
  | { ok: false; limit: string }
  | { ok: false; similar: RideCard[] };

/**
 * "Post ride". With similar open rides and no `postAnyway`, nothing is saved
 * and the similar rides come back, so the page can offer them first.
 */
export async function createRide(
  db: Db,
  viewer: Viewer,
  input: TripInput,
  { now, postAnyway = false }: { now: Date; postAnyway?: boolean },
): Promise<CreateResult> {
  if (!viewer) return { ok: false, refusal: 'not_signed_in' };
  const v = validateTrip(input, { now });
  if (!v.ok) return { ok: false, errors: v.errors };
  const f = v.value;

  if (!postAnyway) {
    const similar = await findSimilarRides(db, viewer, { destination: f.destination, airport: f.airport, departAt: f.departAt }, { now });
    if (similar.length > 0) return { ok: false, similar };
  }

  return db.transaction(async (tx) => {
    await lockStudent(tx, viewer.id);
    const [counts] = await tx.query<{ posted: number; open: number }>(
      `select
         (select count(*) from trips where organizer_id = $1 and created_at > $2)::int as posted,
         (select count(*) from trips where organizer_id = $1 and status = 'open' and depart_at > $3)::int as open`,
      [viewer.id, new Date(now.getTime() - DAY_MS), now],
    );
    const limit = postProblem({ postedLast24h: counts.posted, openOrganized: counts.open });
    if (limit) return { ok: false, limit } as const;
    // The ciphertexts are bound to the ride's id (audit RS-08), so take the
    // id from the identity sequence first and insert the row with it.
    const [{ id }] = await tx.query<{ id: number }>(
      "select nextval(pg_get_serial_sequence('trips', 'id'))::int as id",
    );
    await tx.query(
      `insert into trips (id, organizer_id, destination_key, airport, direction, depart_at, flex_minutes, max_people,
         transport, destination_enc, origin_area_enc, notes_enc, fare_enc, created_at)
       overriding system value
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [
        id, viewer.id, destinationKey(f.destination, f.airport), f.airport, f.direction, f.departAt, f.flexMinutes,
        f.maxPeople, f.transport,
        encrypt(f.destination, 'destination', viewer.id, id),
        encrypt(f.originArea, 'origin_area', viewer.id, id),
        encrypt(f.notes, 'notes', viewer.id, id),
        encrypt(f.estTotalFareCents === null ? null : String(f.estTotalFareCents), 'fare', viewer.id, id),
        now,
      ],
    );
    // The organizer is a member from the start.
    await tx.query('insert into trip_members (trip_id, user_id, joined_at) values ($1, $2, $3)', [id, viewer.id, now]);
    return { ok: true, id } as const;
  });
}

// --- Join, leave, close ---------------------------------------------------------

async function lockTrip(tx: Db, id: number): Promise<TripState | null> {
  const rows = await tx.query<TripRow>(`select ${TRIP_COLUMNS} from trips t where t.id = $1 for update`, [id]);
  return rows[0] ? toState(rows[0]) : null;
}

async function loadMembers(tx: Db, id: number) {
  const rows = await tx.query<{ user_id: number; joined_at: Date | string }>(
    'select user_id, joined_at from trip_members where trip_id = $1',
    [id],
  );
  return rows.map((r) => ({ userId: r.user_id, joinedAt: new Date(r.joined_at) }));
}

export type JoinResult =
  | { ok: true }
  | { ok: false; reason: 'not_signed_in' | 'not_found' | 'closed' | 'departed' | 'full' | 'already_member' }
  | { ok: false; limit: string };

/** "Join ride": first click wins, no approval step. */
export async function joinRide(db: Db, viewer: Viewer, id: number, { now }: { now: Date }): Promise<JoinResult> {
  if (!viewer) return { ok: false, reason: 'not_signed_in' };
  return db.transaction(async (tx) => {
    // The student first, then the ride: always this order, so no deadlocks.
    await lockStudent(tx, viewer.id);
    const trip = await lockTrip(tx, id);
    if (!trip) return { ok: false, reason: 'not_found' } as const;
    const decision = decideJoin(trip, await loadMembers(tx, id), viewer.id, now);
    if (!decision.ok) return decision;
    const [{ n }] = await tx.query<{ n: number }>(
      "select count(*)::int as n from trip_activity where user_id = $1 and action = 'joined' and at > $2",
      [viewer.id, new Date(now.getTime() - DAY_MS)],
    );
    const limit = joinProblem({ joinedLast24h: n });
    if (limit) return { ok: false, limit } as const;
    await tx.query('insert into trip_members (trip_id, user_id, joined_at) values ($1, $2, $3)', [id, viewer.id, now]);
    await tx.query("insert into trip_activity (trip_id, user_id, action, at) values ($1, $2, 'joined', $3)", [id, viewer.id, now]);
    return { ok: true } as const;
  });
}

export type LeaveResult =
  | { ok: true }
  | { ok: false; reason: 'not_signed_in' | 'not_found' | 'not_member' | 'organizer_leave' | 'departed' };

/** "Leave ride". Their flight goes with them. */
export async function leaveRide(db: Db, viewer: Viewer, id: number, { now }: { now: Date }): Promise<LeaveResult> {
  if (!viewer) return { ok: false, reason: 'not_signed_in' };
  return db.transaction(async (tx) => {
    const trip = await lockTrip(tx, id);
    if (!trip) return { ok: false, reason: 'not_found' } as const;
    const decision = decideLeave(trip, await loadMembers(tx, id), viewer.id, now);
    if (!decision.ok) return decision;
    await tx.query('delete from trip_members where trip_id = $1 and user_id = $2', [id, viewer.id]);
    await tx.query("insert into trip_activity (trip_id, user_id, action, at) values ($1, $2, 'left', $3)", [id, viewer.id, now]);
    return { ok: true } as const;
  });
}

export type CloseResult = { ok: true } | { ok: false; reason: 'not_signed_in' | 'not_found' | 'not_organizer' | 'already_closed' };

/** "Close ride": the organizer only. Riders keep their seats; no one new can join. */
export async function closeRide(db: Db, viewer: Viewer, id: number, { now }: { now: Date }): Promise<CloseResult> {
  if (!viewer) return { ok: false, reason: 'not_signed_in' };
  return db.transaction(async (tx) => {
    const trip = await lockTrip(tx, id);
    if (!trip) return { ok: false, reason: 'not_found' } as const;
    const decision = decideClose(trip, viewer.id);
    if (!decision.ok) return decision;
    await tx.query("update trips set status = 'closed', closed_at = $2 where id = $1", [id, now]);
    return { ok: true } as const;
  });
}

// --- Flight details ---------------------------------------------------------------

export type FlightResult =
  | { ok: true; removed: boolean }
  | { ok: false; errors: Partial<Record<'flightNumber' | 'flightDate' | 'terminal', string>> }
  | { ok: false; reason: 'not_signed_in' | 'not_found' | 'not_member' | 'departed' | 'flight_not_airport' };

/** A rider saves (or clears) their own flight. Only for airport rides, before they leave. */
export async function saveFlight(
  db: Db,
  viewer: Viewer,
  id: number,
  input: { flightNumber?: unknown; flightDate?: unknown; terminal?: unknown },
  { now }: { now: Date },
): Promise<FlightResult> {
  if (!viewer) return { ok: false, reason: 'not_signed_in' };
  return db.transaction(async (tx) => {
    const rows = await tx.query<TripRow>(`select ${TRIP_COLUMNS} from trips t where t.id = $1 for update`, [id]);
    const r = rows[0];
    if (!r) return { ok: false, reason: 'not_found' } as const;
    if (!r.airport) return { ok: false, reason: 'flight_not_airport' } as const;
    const trip = toState(r);
    if (hasDeparted(trip, now)) return { ok: false, reason: 'departed' } as const;
    const members = await loadMembers(tx, id);
    if (!members.some((m) => m.userId === viewer.id)) return { ok: false, reason: 'not_member' } as const;
    const v = validateFlight(input, { airport: r.airport, departAt: trip.departAt });
    if (!v.ok) return { ok: false, errors: v.errors } as const;
    const { flightNumber, flightDate, terminal } = v.value;
    const value = flightNumber || terminal ? JSON.stringify({ number: flightNumber, date: flightDate, terminal }) : null;
    await tx.query('update trip_members set flight_enc = $3 where trip_id = $1 and user_id = $2', [
      id, viewer.id, encrypt(value, 'flight', viewer.id, id),
    ]);
    return { ok: true, removed: value === null } as const;
  });
}

/** A stored flight value; ones saved before terminals existed have no terminal. */
function readFlight(json: string | null): Flight | null {
  if (json === null) return null;
  const f = JSON.parse(json) as Partial<Flight>;
  return { number: f.number ?? null, date: f.date ?? null, terminal: f.terminal ?? null };
}

// --- Account deletion and key rotation ----------------------------------------------

/**
 * Rideshare's part of deleting an account (CLAUDE.md hard rule 5; security
 * audit SA-04). deleteAccount() in lib/auth/delete-account.ts calls this inside
 * its transaction, before it deletes the user. It deletes the rides they
 * organized (with everyone's memberships, flights and activity on them), their
 * memberships in other rides, and their activity. The `on delete cascade`
 * foreign keys would do the same when the user row goes; this makes it
 * explicit and lets the foundation report the counts.
 */
export async function deleteRideshareDataForUser(tx: Db, userId: number): Promise<{ rides: number; memberships: number }> {
  const rides = await tx.query<{ id: number }>('delete from trips where organizer_id = $1 returning id', [userId]);
  const memberships = await tx.query<{ trip_id: number }>('delete from trip_members where user_id = $1 returning trip_id', [userId]);
  await tx.query('delete from trip_activity where user_id = $1', [userId]);
  return { rides: rides.length, memberships: memberships.length };
}

/**
 * Re-encrypts every stored value that needsReencrypt() flags: values under an
 * older master key (after rotating RIDESHARE_ENCRYPTION_KEY, with the old key
 * in RIDESHARE_ENCRYPTION_KEY_PREVIOUS) and legacy rs1 values that aren't
 * bound to their ride (audit RS-08). Each comes back as rs2 under the current
 * key, bound to the ride it's on. Values already like that are skipped.
 */
export async function reencryptAll(db: Db): Promise<number> {
  let changed = 0;
  const trips = await db.query<TripRow>(`select ${TRIP_COLUMNS} from trips t`);
  for (const r of trips) {
    const cols = ['destination_enc', 'origin_area_enc', 'notes_enc', 'fare_enc'] as const;
    if (!cols.some((c) => needsReencrypt(r[c]))) continue;
    const fields = { destination_enc: 'destination', origin_area_enc: 'origin_area', notes_enc: 'notes', fare_enc: 'fare' } as const;
    const next = cols.map((c) => encrypt(decrypt(r[c], fields[c], r.organizer_id, r.id), fields[c], r.organizer_id, r.id));
    // Only if nothing changed since we read it (audit RS-07); a skipped row is picked up on the next run.
    const updated = await db.query(
      `update trips set destination_enc = $2, origin_area_enc = $3, notes_enc = $4, fare_enc = $5
       where id = $1 and destination_enc = $6 and origin_area_enc = $7
         and notes_enc is not distinct from $8 and fare_enc is not distinct from $9 returning id`,
      [r.id, ...next, r.destination_enc, r.origin_area_enc, r.notes_enc, r.fare_enc],
    );
    changed += updated.length;
  }
  const flights = await db.query<{ trip_id: number; user_id: number; flight_enc: string }>(
    'select trip_id, user_id, flight_enc from trip_members where flight_enc is not null',
  );
  for (const m of flights) {
    if (!needsReencrypt(m.flight_enc)) continue;
    const updated = await db.query(
      'update trip_members set flight_enc = $3 where trip_id = $1 and user_id = $2 and flight_enc = $4 returning trip_id',
      [m.trip_id, m.user_id, encrypt(decrypt(m.flight_enc, 'flight', m.user_id, m.trip_id), 'flight', m.user_id, m.trip_id), m.flight_enc],
    );
    changed += updated.length;
  }
  return changed;
}
