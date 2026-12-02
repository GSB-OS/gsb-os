# Rideshare module

**Owner:** Wakaba · **Branches:** `feature/rideshare` (plan and logic, PR #7),
`feature/rideshare-app` (tables, pages, encryption) · **Reviewer:** TBD (see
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

## Status

Built and working against Postgres (checkpoint 2): every v1 row below works
end to end on real data, behind login. Nothing on the Rideshare pages is
placeholder data; `npm run rideshare:seed` adds six sample rides for demos and
user tests on dev and preview databases.

## Scope

| v1 (this module) | Not in v1 (v2 list) |
|---|---|
| Post a ride: destination, general origin area, date and time, optional flexibility (± minutes), group size 2–6 (default 4), optional notes, optional transport (rideshare or own car) | Ratings |
| Browse upcoming rides grouped by day, filtered by destination (SFO, SJC, OAK, San Francisco, Tahoe, other) | In-app chat or a trip comment thread |
| Join a ride, first click wins, with no approval step | Payments |
| On posting, offer open rides to the same place near that time first ("Join one instead?") | Recurring trips |
| My rides: rides I posted, rides I've joined, past rides | Notifications and delay emails |
| Members can leave before departure | Live flight status (see [Airport trips](#airport-trips)) |
| The poster closes a ride (booked or full); closed rides accept no one new | Reopening a closed ride |
| Optional estimated total fare, with the per-person split shown | Admin moderation of rides (Events has it; see open items) |
| Airport trips phase 1: airport, direction, each member's own flight number and date | |

## Data rules

- **Never stored:** phone numbers, home or street addresses, financial data,
  payment handles (Venmo, Zelle, Cash App, PayPal).
- **Origin and destination are general places only** ("GSB campus", "San
  Francisco"), never a street address. `validateTrip` rejects text that looks
  like a street address, and notes that contain a phone number, email address,
  payment handle or street address. It catches the common cases, not all of
  them, so the help text under each field also says what to leave out.
- **Who sees what:**

  | | Anyone signed in | Riders in the ride | The person who posted |
  |---|---|---|---|
  | Ride details, notes, seats left, fare | ✓ | ✓ | ✓ |
  | Poster's name | "Casey P." | Full name | ✓ |
  | Riders' names and Stanford emails | | ✓ | ✓ |
  | A rider's flight and terminal | | Their own only | Everyone's |
  | Who joined and left | | | ✓ |

  Hidden things are never sent to the browser: `getRideDetail` leaves them out
  rather than the page hiding them. A rider can't even tell whether another
  rider added a flight.
- **The estimated fare is a trip estimate, not personal financial data.** It's
  shown as a split in whole dollars, rounded up ("About $80 total · $20 each
  with 4 people"). GSB OS never handles payment. *Flag for the group: confirm
  everyone agrees this is fine under the "no financial data" rule.*
- **Deleting an account** deletes that student's rides (with everyone's
  memberships on them), their memberships in other rides, their flights and
  their join/leave history. See [Account deletion](#account-deletion).
- A student can't join the same ride twice. The organizer is a member.
- Past rides are hidden from browse. They stay on My rides under "Past" for
  90 days (the most recent 20).

## Contact between riders

Riders reach each other by **Stanford email only**. At checkpoint 2 the team
asked whether students would really coordinate a ride by email, and a tester
asked for riders' WhatsApp details (user test 1, second run). We looked at
four options:

| Option | Decision |
|---|---|
| **Email, with a starter message** | **Chosen.** "Email all riders" opens one email to everyone else in the ride, with the ride in the subject and a message asking how everyone wants to coordinate ("for example a WhatsApp group, a group text or this email thread"). Riders who want WhatsApp or texts swap numbers in that email. |
| A phone or WhatsApp field on each rider | Not built. It breaks hard rule 1 (no phone numbers stored anywhere), and anyone can join a ride, so join-and-leave could collect numbers, the same risk as SA-20 with flights. It would need a team decision to change the rule and a new security review. |
| A Slack handle on each rider | v2 at most. It's a new personal field, which means a migration and a team decision. |
| A comment thread on each ride | v2 (already on the v2 list). |

**Why:** riders get the group chat they asked for in one step, and GSB OS never
holds a phone number, so a leak or a bad actor joining rides can't expose one.
Each rider decides what to share, and only with the people in their ride.

The link is built by `emailAllRiders` in `lib/rideshare/format.js` (tested in
`tests/rideshare/format.test.js`). Addresses are percent-encoded so nobody can
add hidden recipients (SA-29). User test:
[`06-coordinate-with-riders.md`](../user-tests/rideshare/06-coordinate-with-riders.md).

## Data model

Migration: [`db/migrations/rideshare/001_create_trips.sql`](../../db/migrations/rideshare/001_create_trips.sql)
(approved by Yerbatyr). Three tables:

- `trips`: one row per ride. The columns queries filter and sort on are plain:
  `organizer_id`, `destination_key` (the browse filter: `sfo`, `sjc`, `oak`,
  `sf`, `tahoe`, `other`), `airport`, `direction`, `depart_at`,
  `flex_minutes`, `max_people`, `transport`, `status`, `created_at`,
  `closed_at`. Everything the student typed is in `*_enc` columns, encrypted:
  `destination_enc`, `origin_area_enc`, `notes_enc`, `fare_enc`.
- `trip_members`: `(trip_id, user_id)` primary key (so nobody joins twice),
  `joined_at`, and `flight_enc`, the member's own flight number and date,
  encrypted under their key.
- `trip_activity`: who joined and left each ride, and when. The organizer sees
  it (SA-20), and the daily join limit counts from it.

Every reference to `users` and `trips` is `on delete cascade`. No changes to
`lib/types.ts`: Rideshare's types live in `lib/rideshare/`.

Differences from the PR #7 proposal: free text is encrypted (so the length
checks moved from the database to `validateTrip`), `destination_key` was added
for the filters, `trip_activity` was added for SA-20, and `closed_at` records
when a ride was closed.

## Encryption

`lib/rideshare/crypto.ts`, following the plan in [`ENCRYPTION.md`](../../ENCRYPTION.md).

- AES-256-GCM, a fresh random 12-byte IV for every value.
- **One key per student**: HKDF-SHA256 of the master key with the student's
  id. Ride fields are encrypted under the organizer's key; a flight under the
  rider's own key.
- **Bound to field and owner**: the GCM associated data is the field name and
  the owner's id, so a ciphertext copied into another column or another
  student's row fails to decrypt instead of showing the wrong data (tested).
- **Master key**: `RIDESHARE_ENCRYPTION_KEY`, 64 hex characters from
  `openssl rand -hex 32`, set separately in each Vercel environment and never
  in git. Without it, production and Vercel previews show an error on the
  Rideshare pages that read or write rides (the rest of the site works); they
  never fall back to a dev key. A random dev key is created once in `.data/`
  (gitignored) only when the database is your own local one, and the server
  log says so; any other database without the key is an error.
- **Rotation**: move the current key to `RIDESHARE_ENCRYPTION_KEY_PREVIOUS`,
  set a new `RIDESHARE_ENCRYPTION_KEY`, deploy, then run
  `npm run rideshare:reencrypt` against that environment's database. Each
  value records which key encrypted it, so old values keep working until
  they're re-encrypted. When the script reports 0 left, remove the previous key.
- What stays plain: times, sizes, status and fixed choices (airport, direction,
  transport, destination filter), because queries filter and sort on them.
  None of them is free text a student typed.

Rideshare's helper is self-contained so Yerbatyr can lift it into the shared
foundation (issue SA-12) without changing the stored format.

## Joining safely

First click wins, and two people clicking for the last seat at the same moment
must not overfill the ride. A conditional insert on its own (`insert ... where
(select count(*) ...) < max_people`) is **not** enough: under Postgres's
default isolation both transactions can count 3 of 4 and both insert. So each
join locks the trip row first (`lib/rideshare/store.ts`, `joinRide`):

```sql
begin;
select ... from trips where id = $1 for update;   -- second click waits here
select user_id, joined_at from trip_members where trip_id = $1;
-- decideJoin(trip, members, userId, now) in lib/rideshare/trips.js
insert into trip_members (trip_id, user_id) values ($1, $2);
insert into trip_activity (trip_id, user_id, action) values ($1, $2, 'joined');
commit;
```

Leaving, closing and saving a flight take the same lock. Posting inserts the
ride and the organizer's membership in one transaction.
`tests/rideshare/concurrency.test.js` races five students for one seat on a
real Postgres and checks exactly one gets it (runs with `DATABASE_URL` set,
part of `npm run test:db`).

## Security audit SA-20

The audit found that joining a ride showed every rider's email and flight, so
join-and-leave could map who is away and when. Fixed with:

- **Flights only to their owner and the organizer** (`canSeeFlight`), never to
  other riders, and whether a rider added one is hidden too.
- **Join limit**: 10 rides per student per rolling 24 hours, counted from
  `trip_activity`, so leaving again doesn't reset it.
- **Join/leave log** for the organizer on the ride page.
- **Flight fields clearly optional**, with "Only you and the person who posted
  this ride can see it" next to them.

## Cost controls

Rideshare calls no paid API. Its costs are Neon storage and compute and Vercel
function time. Limits in `lib/rideshare/limits.js`, checked on the server:

| Limit | Value | Why |
|---|---|---|
| Rides posted per student | 5 per rolling 24 hours | Nobody can fill the database or the feed |
| Open upcoming rides one student organizes | 8 | Same |
| Rides joined per student | 10 per rolling 24 hours, leaves included | SA-20, and bounds writes |
| Browse feed | 100 rides, next 60 days | Bounded query and page size |
| My rides, past | 20 rides, last 90 days | Same |
| "Join one instead?" | 50 candidates | Same |
| Text fields | 80 characters for places, 500 for notes | Bounded row size |
| Group size, flexibility, fare | 2–6 people, 0–120 min, up to $1,000 | Database checks too |

When a limit is hit, the student sees what happened and when to try again
("You've posted 5 rides in the last 24 hours, the most we allow. Try again
tomorrow.").

## Server rules

Pure rules in `lib/rideshare/trips.js`, `validation.js` and `limits.js`; the
data layer `store.ts` loads rows, asks them, then writes. Server actions in
`actions.ts` read the viewer from the session, never from the form.

| Action | Who | Rule (function) |
|---|---|---|
| Post a ride | Any signed-in student | `validateTrip`, `postProblem`, then `findSimilarRides` |
| Join | Any student not in it | `decideJoin`, `joinProblem` |
| Leave | Members except the organizer | `decideLeave`: before departure; the organizer closes instead |
| Close | Organizer | `decideClose`: once |
| See names and emails | Members of that ride | `canSeeMemberDetails` |
| See a flight | That rider and the organizer | `canSeeFlight` |
| Add a flight | Each member, for themselves | `validateFlight`: airport rides only, before departure; date within a day of the ride |
| "Join one instead?" | Shown on submit, before saving | `similarTrips`: same filter (or same place for "other"), open, not full, within 90 minutes plus that ride's flexibility |
| Browse feed | Everyone signed in | `groupByDay`: upcoming only, by Pacific day |

Times are stored in UTC and shown in Pacific time (`lib/rideshare/time.js`,
`format.js`). That overlaps with `lib/events/calendar.js`; we can agree on one
shared helper later.

## Pages

| Route | What |
|---|---|
| `/rideshare` | Upcoming rides by day, destination filter, "Post a ride" |
| `/rideshare/new` | Post form. On submit, open rides to the same place around then are offered first, with "Post my ride anyway" |
| `/rideshare/[id]` | Details, seats, fare; Join ride / Leave ride / Close ride (confirmed on the page); riders and emails for members, with "Email all riders" (a starter message asking how to coordinate, see [Contact between riders](#contact-between-riders)); your flight and terminal; who joined and left for the organizer |
| `/rideshare/mine` | My rides: Posted, Joined and Past tabs |

Every page has a friendly error state (`app/rideshare/error.tsx`), an empty
state, and a not-found page for missing rides. Checked with axe for WCAG 2.2
AA at desktop and phone width, light and dark.

## Account deletion

`deleteRideshareDataForUser(tx, userId)` in `lib/rideshare/store.ts`. The
foundation's `deleteAccount` (`lib/auth/delete-account.ts`, security audit
SA-04) calls it inside its transaction before deleting the user. The cascades
do the same if the user row is deleted directly. Tested here and in
`tests/auth/delete-account.test.js`: nothing references the student afterwards.

## Airport trips

**Phase 1 (v1, built):** `trips.airport` (SFO, SJC, OAK) and `trips.direction`
(to or from the airport), set together. Each member can add their own flight
number and date, encrypted, visible only to them and the organizer.

**Phase 2 (v2): live flight status.** An external flight API, key in
`.env.local` and Vercel env vars only. Fetch when a member opens the ride
page, cache for 10–15 minutes, and show "Updated 5 min ago". No polling cron:
Vercel Hobby cron jobs run at most once a day.

**Phase 3 (v2 stretch):** delay emails and a trip comment thread.

## Running it

```sh
npm run db:seed          # test users (needs SEED_USER_PASSWORD in .env.local)
npm run rideshare:seed   # six sample rides dated from today
npm run dev
npm test                 # includes tests/rideshare/
```

## Open items

- [ ] Set `RIDESHARE_ENCRYPTION_KEY` in the Vercel preview and production environments (a different value each), with a copy in the team password manager
- [ ] Group agrees the estimated fare is OK under "no financial data"
- [x] Foundation's `deleteAccount` calls `deleteRideshareDataForUser` (SA-04)
- [ ] Decide with Alejandro whether admins can moderate rides the way they can events (PR #7 review note)
- [ ] User tests with people outside the team: [`docs/user-tests/rideshare/`](../user-tests/rideshare/)
- [ ] Reviewer assigned
