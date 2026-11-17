# Rideshare module: plan

**Owner:** Wakaba · **Branch:** `feature/rideshare` · **Reviewer:** TBD (see
open items in [`../project-brief.md`](../project-brief.md))

Students share rides to places like SFO, SJC and downtown SF. Most trips are
people splitting an Uber or Lyft; a trip can also be a student offering seats
in their own car. Replaces the "anyone going to SFO Friday?" Slack posts.

**Naming.** In the code and tables, a post is a **trip** and the person who
posted it is its **organizer** (most rides are shared Ubers with no driver).
On screen, copy follows the "Words we use" table in
[`voice-and-writing.md`](../../design-system/voice-and-writing.md): **ride**
and **seats**, so "Post a ride", "Join ride", "2 of 4 seats left", "Close
ride", "My rides". The poster is shown by name ("Posted by Wakaba"), and
"driver" only when the trip is in their own car.

## Scope

| v1 (this module) | Not in v1 (v2 list) |
|---|---|
| Post a ride: destination, general origin area, date and time, optional flexibility (± minutes), group size 2–6 (default 4), optional notes, optional transport (rideshare or own car) | Ratings |
| Browse upcoming rides grouped by day, filtered by destination (SFO, SJC, OAK, San Francisco, Tahoe, other) | In-app chat or a trip comment thread |
| Join a ride, first click wins, with no approval step, up to 5 joins a day (see [Join limits and activity](#join-limits-and-activity)) | Payments |
| While posting, show rides to the same destination near that time ("Join one instead?") | Recurring trips |
| My rides: rides I posted and rides I've joined | Notifications and delay emails |
| Members can leave before departure | Live flight status (see [Airport trips](#airport-trips)) |
| The poster closes a ride (booked or full); closed rides accept no one new | Reopening a closed ride |
| Optional estimated total fare, with the per-person split shown | |
| Airport trips phase 1: airport, direction, each member's own flight number and date | |

Empty states and errors follow
[`voice-and-writing.md`](../../design-system/voice-and-writing.md); pages use
the design system components.

## Week 8 target

The brief only asks for **a stub `/rideshare` page merged to `main`**:

1. `/rideshare` exists behind login and uses the shared layout and nav.
2. It shows one line about the module and the empty state: "No rides yet.
   Heading to SFO? Post a ride and split the cost." (the guide's own example)
3. PR merged, page reachable on the preview deployment, screenshot in the PR.

This needs Yerbatyr's foundation (Next.js app, login, layout) on `main` first.
The logic in `lib/rideshare/` and its tests are written now so the real pages
are quick to build afterwards.

## Data rules

- **Never stored:** phone numbers, home or street addresses, financial data,
  payment handles (Venmo, Zelle, Cash App, PayPal).
- **Origin and destination are general places only** ("GSB campus", "San
  Francisco"), never a street address. `validateTrip` rejects text that looks
  like a street address, and notes that contain a phone number, email address,
  payment handle or street address. It catches the common cases, not all of
  them, so the help text under each field also says what to leave out.
- **Contact is by Stanford email only.** Because joining needs no approval,
  joining alone reveals little (security audit SA-20, issue #60):
  - The organizer sees every rider's name, Stanford email and flight.
  - Each rider sees their own entry in full.
  - Other riders see each other's names and emails only once the organizer
    closes the ride. Closing is the organizer confirming the group. Until
    then the organizer gets in touch, since they can see every email.
  - Flight number and date are never shown to other riders.
  - Everyone else sees the ride, the poster's first name and the seats left.
- **The estimated fare is a trip estimate, not personal financial data.** It's
  shown as a split in whole dollars, rounded up ("About $80 total · $20 each
  with 4 people"). GSB OS never handles payment. *Flag for the group: confirm everyone agrees this is fine
  under the "no financial data" rule.*
- **Deleting an account** deletes that student's trips and memberships
  (`on delete cascade`). If the organizer deletes their account, their trips
  go too, including for the other members.
- A student can't join the same trip twice. The organizer is a member.
- Past trips are hidden from browse. They stay on My rides under "Past".

## Data model (proposal, needs Yerbatyr's approval first)

These tables go in the **shared migrations folder** and their types in the
**shared `lib/types.ts`**, so per the team rules this is posted in the group
chat before anything is written there. Nothing in this branch touches those
files.

Assumes the foundation matches Events' assumptions (to confirm with
Yerbatyr): `pg` with a `Pool` for interactive transactions, `users.id` as an
integer identity column, `currentUser()` from `lib/auth`.

```sql
create table trips (
  id                    integer generated always as identity primary key,
  organizer_id          integer not null references users(id) on delete cascade,
  destination           text not null check (char_length(destination) between 2 and 80),
  origin_area           text not null check (char_length(origin_area) between 2 and 80),
  depart_at             timestamptz not null,
  flex_minutes          integer check (flex_minutes between 0 and 120),
  max_people            integer not null default 4 check (max_people between 2 and 6),
  transport             text check (transport in ('rideshare', 'own_car')),
  est_total_fare_cents  integer check (est_total_fare_cents between 1 and 100000),
  notes                 text check (char_length(notes) <= 500),
  airport               text check (airport in ('SFO', 'SJC', 'OAK')),
  direction             text check (direction in ('to_airport', 'from_airport')),
  status                text not null default 'open' check (status in ('open', 'closed')),
  created_at            timestamptz not null default now(),
  check ((airport is null) = (direction is null))
);
create index trips_depart_at_idx on trips (depart_at);
create index trips_organizer_idx on trips (organizer_id);

create table trip_members (
  trip_id        integer not null references trips(id) on delete cascade,
  user_id        integer not null references users(id) on delete cascade,
  joined_at      timestamptz not null default now(),
  flight_number  text check (flight_number ~ '^[A-Z0-9]{2}[0-9]{1,4}[A-Z]?$'),
  flight_date    date,
  primary key (trip_id, user_id)
);
create index trip_members_user_idx on trip_members (user_id);
```

Differences from the first draft of the spec, for the team to confirm:

- The fare is stored as **whole cents** (`est_total_fare_cents integer`)
  rather than a decimal, so splits don't drift. It's shown in whole dollars.
- `(trip_id, user_id)` is the **primary key**, which also gives the "can't
  join twice" uniqueness.
- The database also checks "airport and direction go together".

## Joining safely

First click wins, and two people clicking for the last spot at the same moment
must not overfill the trip. A conditional insert on its own (`insert ... where
(select count(*) ...) < max_people`) is **not** enough: under Postgres's
default isolation both transactions can count 3 of 4 and both insert. So each
join locks the trip row first:

```sql
begin;
select * from trips where id = $1 for update;     -- second click waits here
select user_id, joined_at from trip_members where trip_id = $1;
-- decideJoin(trip, members, userId, now, history) in lib/rideshare/trips.js
insert into trip_members (trip_id, user_id) values ($1, $2);
insert into trip_activity (trip_id, user_id, kind) values ($1, $2, 'joined');
commit;
```

The second transaction only reads the members after the first commits, so it
sees the trip as full and gets "This ride is full." The primary key backs up
the double-join rule if the same person clicks twice. Leaving and closing take
the same lock. Posting a trip inserts the trip and the organizer's membership
in one transaction.

## Server rules

All in `lib/rideshare/` as pure functions with tests (`node --test
'tests/rideshare/*.test.js'`). Server actions load rows, ask these, then write.

| Action | Who | Rule (function) |
|---|---|---|
| Post a ride | Any signed-in student | `validateTrip`: required fields, future time within 180 days, limits above, no addresses or contact details |
| Join | Any student not in it | `decideJoin`: open, not departed, not full, not already a member, within the join limits (`checkJoinLimits`) |
| Leave | Members except the organizer | `decideLeave`: before departure; the organizer closes instead |
| Close | Organizer | `decideClose`: once |
| See names, emails, flights | Organizer, each rider for themselves, other riders once closed (no flights) | `memberVisibility`, `membersForViewer` |
| See who joined and left | Organizer | `activityForOrganizer`, `activityLabel` |
| Add flight details | Each member, for themselves | `validateFlight`: airport trips only; date within a day of the trip |
| "Join one instead?" | Shown while posting | `similarTrips`: same destination, open, not full, within 90 minutes plus that trip's flexibility |
| Browse feed | Everyone signed in | `groupByDay`: upcoming only, by Pacific day |
| Seats and fare lines | Everyone | `seatsLabel`, `fareSummary` |

Times are stored in UTC and shown in Pacific time (`lib/rideshare/time.js`).
That file overlaps with `lib/events/calendar.js`; once both are on `main`, we
can agree on one shared helper.

## Join limits and activity

Rules in `lib/rideshare/trips.js` (`JOIN_LIMITS`, `checkJoinLimits`):

- At most 5 joins in any 24 hours. Leaving doesn't give a join back.
- No rejoining a ride you left until an hour has passed.
- Refusals say when to try again, through `messageFor`: "You've joined 5
  rides in the last 24 hours. Try again after Thu, Nov 12 · 6:00 pm."

`decideJoin` and `decideLeave` return an `activity` event (`joined` or `left`)
to save with the change. Nothing stores it yet. The table it needs, for the
shared migrations folder once Yerbatyr approves:

```sql
create table trip_activity (
  id        integer generated always as identity primary key,
  trip_id   integer not null references trips(id) on delete cascade,
  user_id   integer not null references users(id) on delete cascade,
  kind      text not null check (kind in ('joined', 'left')),
  at        timestamptz not null default now()
);
create index trip_activity_user_at_idx on trip_activity (user_id, at);
create index trip_activity_trip_idx on trip_activity (trip_id, at);
```

- The join action loads the student's rows from the last 24 hours (`where
  user_id = $2 and at > now() - interval '24 hours'`) as `history`.
- The trip row lock doesn't stop one student joining two rides at once, so
  the join also takes a per-student lock first, before the trip lock:
  `select pg_advisory_xact_lock(hashtext('rideshare-join'), $2)`.
- Rows cascade when the account or the trip is deleted. Rows for departed
  trips can be deleted after a week.

## Pages

| Route | What |
|---|---|
| `/rideshare` | Browse feed by day, destination filter chips, "Post a ride" button |
| `/rideshare/new` | Post form; "Join one instead?" list appears once destination and time are filled in |
| `/rideshare/[id]` | Ride page: details, seats left, fare line, Join ride / Leave ride / Close ride. Member rows go through `membersForViewer` on the server. The organizer also sees the activity log. Flight fields are marked optional |
| `/rideshare/mine` | My rides: posted, joined, past |

## Airport trips

**Phase 1 (v1):** `trips.airport` (SFO, SJC, OAK) and `trips.direction` (to or
from the airport), both optional, set together. Each member can add their own
`flight_number` and `flight_date` on `trip_members`, visible only to the
organizer and to that member.

**Phase 2 (v2): live flight status.** An external flight API, key in
`.env.local` and Vercel env vars only. Fetch when a member opens the trip
page, cache for 10–15 minutes, and show "Updated 5 min ago". No polling cron:
Vercel Hobby cron jobs run at most once a day.

**Phase 3 (v2 stretch):** delay emails and a trip comment thread.

## Open items

- [ ] Yerbatyr approves the tables and the `lib/types.ts` additions (post in the group chat)
- [ ] Group agrees the estimated fare is OK under "no financial data"
- [ ] Reviewer assigned
- [ ] Stub `/rideshare` page once the foundation is on `main`
