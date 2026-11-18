# Events and Calendar module: plan

**Owner:** Alejandro · **Branch:** `feature/events` (later pieces get their own
branches, e.g. `feature/events-calendar-view`) · **Reviewer:** TBD (see open
items in [`../project-brief.md`](../project-brief.md))

A calendar of academic, social, sports and career events. Group leaders and
admins create events; students browse, sign up, and join a waitlist when an
event is full. Replaces the event emails, Slack posts and sign-up Google Forms.

## Scope

| v1 (this module) | Not in v1 |
|---|---|
| Leaders (`group_leader`) and admins create, edit and cancel events | Payments or paid events |
| Categories: academic, social, sports, career; optional link to a group | Ticketing, QR codes, check-in |
| Event list, filterable by category | Google Calendar sync (one- or two-way) |
| Month and week calendar views | Comments or likes on events |
| Event page: details, capacity, spots left, sign-up / leave button | Recurring events |
| Sign-up with capacity and an automatic waitlist | Notifications or reminder emails |
| Waitlist promotion when someone cancels | Sign-up questions or custom forms |
| "My events" page: events I'm going to or waitlisted for, and events I organize | Student-created events |
| Organizer and admins see the attendee list (names only) | **Stretch:** ICS download per event |
| Admin can cancel or remove any event | **Stretch:** banner image (Vercel Blob) |

Stretch items are built only if the v1 rows are merged and working on preview.

## Week 8 target

The brief only asks for **a stub `/events` page merged to `main`** so the full
navigation can be demonstrated:

1. `/events` exists behind login and uses the shared layout and nav.
2. It shows a short description of the module and a friendly empty state
   ("No events yet"). If the `events` migration has landed by then, it lists
   the seeded events (title, date, category) read-only.
3. PR merged to `main`, page reachable on the preview deployment, screenshot in
   the PR.

Creating events, sign-ups, the calendar views and "My events" come after
Week 8.

## Data model (proposal, needs a team announcement first)

These tables go in the **shared migrations folder** and their types in the
**shared `lib/types.ts`**. Per the team rules, this proposal is posted in the
group chat and Yerbatyr reviews the migration before it's merged.
`groups` is Yerbatyr's table; events only reference it.

**Assumed foundation setup (copied from A10, to confirm with Yerbatyr):** the
`pg` library with a `Pool`, so interactive transactions with
`select ... for update` work; `users.id` is an integer identity column;
`currentUser()` from `lib/auth` returns the signed-in user and their role;
tests run with `node --test` against PGlite. Ids below are integer identity
columns to match `users.id`.

```sql
events (
  id            integer generated always as identity primary key,
  title         text not null,
  description   text,                   -- length-limited in validation
  category      text not null check (category in ('academic', 'social', 'sports', 'career')),
  group_id      references groups on delete set null,   -- optional: hosting club/group
  created_by    references users on delete set null,    -- organizer (leader or admin)
  location      text,                   -- campus room or venue name, never a home address
  starts_at     timestamptz not null,
  ends_at       timestamptz not null check (ends_at > starts_at),
  capacity      integer check (capacity > 0),  -- null = no limit
  status        text not null default 'scheduled' check (status in ('scheduled', 'cancelled')),
  created_at    timestamptz default now(),
  updated_at    timestamptz default now()
)

event_signups (
  id            integer generated always as identity primary key,
  event_id      references events on delete cascade,
  user_id       references users on delete cascade,    -- account deletion removes sign-ups
  status        text not null check (status in ('going', 'waitlist')),
  created_at    timestamptz default now(),            -- waitlist order (first come, first served)
  unique (event_id, user_id)            -- one row per student per event
)

event_signup_actions (                  -- migration events/004, issue #72
  id            integer generated always as identity primary key,
  user_id       references users on delete cascade,
  action        text not null check (action in ('sign_up', 'leave')),
  created_at    timestamptz not null default now()  -- rows older than an hour are deleted
)

-- Indexes: events (starts_at) for calendar ranges; events (category, starts_at);
-- event_signups (event_id, status, created_at) for counts and waitlist order;
-- event_signup_actions (user_id, created_at) for the per-hour sign-up limit.
```

"Going" count, spots left and waitlist position are computed with queries, not
stored, so they can never drift. Leaving an event deletes the sign-up row; an
event cancelled by its organizer keeps its rows (status `cancelled`) so
attendees see it as cancelled under "My events" instead of it silently
disappearing.

**Data rules that apply here:**
- No phone numbers, no home addresses, no payment or financial data. Location
  is a campus room or venue name; the form says so.
- The attendee list (names) is shown **only to the event's organizer and to
  admins** (for moderation). Other students see counts only ("32 / 40 going,
  5 on the waitlist") and their own status.
- Banner images (stretch) go to Vercel Blob; the database stores only the URL.
- Deleting a user deletes their sign-ups (cascade) and promotes waitlisted
  students into any spots that frees.

## Pages and routes

| Route | What it shows | Phase |
|---|---|---|
| `/events` | Stub page with empty state (Week 8); then upcoming events list, filter by category (`?category=sports`), 50 a page with a "Show more events" link (`?after=`, keyset on `starts_at, id`, issue #58) | 1 → 2 |
| `/events/[id]` | Event details, host group, spots left, your status, sign up / join waitlist / leave; organizer and admins see attendee names | 2 |
| `/events/new` | Create event form (leaders and admins only) | 2 |
| `/events/[id]/edit` | Edit or cancel event (organizer or admin) | 2 |
| `/events/calendar` | Month view (`?view=month&date=2026-11`) and week view (`?view=week&date=2026-11-09`), category filter | 3 |
| `/events/mine` | Going, waitlisted (with position), and events I organize | 3 |
| `/events/[id]/ics` | ICS file download (stretch) | 4 |

## Code layout (fits the Next.js App Router; adjust to the foundation's conventions)

```
app/events/page.tsx                    list (stub first)
app/events/[id]/page.tsx               event page
app/events/new/page.tsx                create form
app/events/[id]/edit/page.tsx          edit / cancel form
app/events/calendar/page.tsx           month and week views
app/events/mine/page.tsx               my events
app/events/[id]/ics/route.ts           ICS download (stretch)
lib/events/queries.ts                  read queries (list, range for calendar, event, counts, my events)
lib/events/actions.ts                  server actions: create/edit/cancel event, sign up, leave
lib/events/signups.ts                  capacity + waitlist transaction logic (pg Pool client)
lib/events/validation.ts               input validation (category, dates, capacity, text length)
lib/events/calendar.ts                 pure date helpers: month grid, week range, Pacific time
components/events/*                    EventCard, CategoryFilter, MonthGrid, WeekGrid, SignupButton, ...
tests/events/*                         node --test specs: validation, calendar helpers, sign-up logic
```

Everything the module owns lives under these paths. Shared files
(`lib/types.ts`, migrations, seed script) are touched only via announced,
reviewed changes. For the home dashboard, `lib/events/queries.ts` exports
`getUpcomingEvents()`, which returns today's events plus the next 7 days
(scheduled only, ordered by start time), for Yerbatyr to call.

## Server rules (and what the tests check)

- Only signed-in users can see events. Only `group_leader` and `admin` can
  create events; a leader can edit or cancel **their own** events, an admin can
  edit, cancel or remove **any** event. Checked on the server with
  `currentUser()` from `lib/auth`, not just by hiding buttons.
- **Host group** (issue #56): a group leader can only choose a group they lead
  (`group_leaders`, foundation migration `004_group_leaders.sql`), or none.
  On edit they can also keep the event's current group. Admins can choose any
  group. The form lists only those groups, and `createEvent()` and
  `updateEvent()` check the same rule. The seed makes the test leader lead the
  Consulting Club and the Wine Circle.
- Validation: category is one of the four; title 3–120 characters; description
  up to 2000; `ends_at` after `starts_at`; capacity a positive integer or empty
  (no limit); new events can't start in the past.
- **Sign-up** runs in one transaction on a single `pg` Pool client
  (`begin` ... `commit`) that locks the event row (`select ... for update`),
  counts `going` rows, and inserts as `going` if there's room, otherwise
  `waitlist`. Two students racing for the last spot can never both get it.
- **Leaving** deletes the student's row; if it was `going`, the same
  transaction promotes the oldest `waitlist` row to `going`. Capacity can never
  be exceeded.
- Raising capacity promotes that many students from the waitlist. Lowering it
  below the current `going` count is rejected with a friendly message.
- Signing up twice is a no-op (unique row per student per event). No sign-ups
  or changes on cancelled or past events.
- Attendee names are returned only when the viewer is the organizer or an
  admin; the query layer enforces this, so other pages can't leak them by
  accident.
- Deleting a user removes their sign-ups (cascade) and the waitlist is promoted.
- Empty states: no upcoming events, no events in this category, empty month or
  week, nothing under "My events".
- Errors show a friendly message, never a stack trace.
- Times are stored as `timestamptz` and displayed in Pacific time.

Tests run with `node --test` (`npm test`) against PGlite, a real Postgres
in-process, so validation, permissions, sign-up, waitlist promotion and
account-deletion cascades are tested against real SQL, not mocks.

The **concurrency test** is the exception: it fires several sign-ups for the
last spot at once and checks exactly one is `going`. PGlite has a single
connection, so the sign-ups would just run one after another and the row lock
would never be exercised. This test runs against the developer's own dev
database (`.env.local`) and is skipped when no dev database URL is set.
`npm test` runs it on its own after the other test files (`npm run test:db`,
with a 2-minute timeout), so it never competes with them for the CPU.

## Seed data

The foundation seed script includes five events. Events provides those rows:
at least one per category, one linked to each seeded group, one with a small
capacity (e.g. 2) that is already full with a waitlist so the waitlist can be
demoed, one with no capacity limit, and one cancelled event. Dates are
relative to "now" (this week and next) so the calendar never looks empty in a
demo.

## Phases

| Phase | Work | Depends on |
|---|---|---|
| **0: now** (foundation not up yet) | Post schema in chat; write validation and calendar date helpers with tests; build EventCard and calendar grid components against mock data; prepare seed events | Nothing |
| **1: Week 8 target** | Stub `/events` page with empty state in the shared layout, merged to `main`, working on preview | Foundation: Next.js app, auth, layout |
| **2** | Migration for `events` and `event_signups`; event list with category filter; event page; create/edit/cancel for leaders; sign up, waitlist, leave with promotion | Phase 1 merged; `groups` table; role helper |
| **3** | Month and week calendar views; "My events"; attendee list for organizer and admins; `getUpcomingEvents()` (today + next 7 days) for the home dashboard | Phase 2 merged |
| **4: polish + stretch** | Empty states, error messages, mobile layout, admin remove hook for the admin page, account-deletion test, screenshots; then ICS download and banner images if time allows | Admin page; Vercel Blob set up (banners) |

Each phase is one or more small PRs, each with a screenshot and one approval.

## Decisions (defaults until the owner says otherwise)

| Question | Default |
|---|---|
| Who can create, edit or cancel events? | `group_leader` and `admin` only; leaders manage their own events, admins manage any |
| Must an event belong to a group? | No: `group_id` is optional |
| Who sees attendee names? | The organizer and admins (for moderation); everyone else sees counts and their own status |
| Waitlist order | First come, first served by sign-up time |
| Promotion when a spot frees | Automatic, in the same transaction; no confirmation step and no email in v1 |
| Unlimited events | `capacity` empty = no limit, no waitlist |
| Cancelled events | Kept with status `cancelled`, shown as cancelled; no new sign-ups |
| Organizer deletes their account | Event stays (`created_by` set to null); admins can still manage it |
| Calendar library | Hand-built month/week grids with plain date helpers; revisit only if it's slow to build |
| Timezone | Stored in UTC (`timestamptz`), shown in Pacific time |
| Home dashboard feed | `getUpcomingEvents()`: today's events plus the next 7 days |

## Questions for the foundation owner (Yerbatyr)

- Shape of the `groups` table (id, name, slug) and when it lands, since
  `events.group_id` references it.
- How roles (`group_leader` / `admin`) and a student's display name are stored
  on `users`, and how server code checks them (e.g. `currentUser().role`).
- Yes/no: the foundation follows A10's setup as assumed above (`pg` with a
  `Pool`, integer identity `users.id`, `currentUser()` from `lib/auth`,
  `node --test` + PGlite)?

## Status and stand-ins

_Last updated November 13, 2026, on `feature/events-import`._

### What's built

All four phases are built and tested, stacked on four branches that merge in
this order: `feature/events-app` → `feature/events-signups` →
`feature/events-calendar` → `feature/events-polish`. None is merged to `main`
yet; the first PR needs the schema announcement below.

| Phase | Built |
|---|---|
| 1 | `/events` list with seeded events, category chips and empty state, in a stand-in shared layout |
| 2 | `/events/[id]` (details, host group, counts, your status, sign up / join waitlist / leave), `/events/new`, `/events/[id]/edit` (edit, cancel), category filter (`?category=`), sign-up and leave in one locked transaction with waitlist promotion, attendee names for the organizer and admins only |
| 3 | `/events/calendar` month and week views (`?view=month&date=2026-11`, `?view=week&date=2026-11-09`) with Today / previous / next and the category filter, a list by day on phones; `/events/mine` (going, waitlisted with position, events you organize); `getUpcomingEvents()` |
| 4 | Admin **Remove event** (separate from cancel) and `removeEvent()`; `releaseAccountSignups()` for account deletion; **Add to calendar** menu: Google Calendar and Outlook.com links pre-filled from the same data as the .ics file (`lib/events/calendar-links.js`), plus the .ics download (`/events/[id]/ics`); all-day events go in as dates; empty states, friendly errors, phone width, dark mode and keyboard focus checked on every page as each test user |

Not built: banner images (stretch, needs Vercel Blob).

### Daily import from Stanford calendars (`feature/events-import`)

> **Scope note:** this goes beyond the v1 plan above. The scope table has no
> imported events, and "Google Calendar sync" is explicitly out of v1. Alejandro
> asked for it on November 13, 2026. It needs the group's agreement (and
> Yerbatyr's review of migration 002) before it merges. If the group says no,
> it moves to the v2 list.

Once a day, Events is filled with public GSB events from Stanford's own
calendars, next to the events group leaders create here.

| Source (`events.source`) | Site | What's imported |
|---|---|---|
| `stanford_events` | events.stanford.edu, the public Localist JSON API (`/api/2/events`, `/api/2/departments`) | The next 30 days. Only GSB events: from a GSB department (name says GSB or Graduate School of Business, website on gsb.stanford.edu, or listed in `GSB_DEPARTMENT_NAMES`) or located at the Knight Management Center. Private and rejected events are skipped; "canceled" shows as cancelled. One event per occurrence. |
| `gsb_site` | www.gsb.stanford.edu/events, parsed from HTML | The listing and each GSB event page, next 30 days, including academic calendar rows (exams, recesses). Events that are also on events.stanford.edu (same title and start time) are skipped. Rows linking to other sites (groups.stanford.edu) are imported from the listing only, and link to the GSB events listing. |
| `stanford_live` | live.stanford.edu | **Not imported.** Its robots.txt allows only crawlers it names and ends with `User-agent: *` / `Disallow: /`, which covers us. Each run re-checks robots.txt and says so in the summary. Building it needs Stanford Live's permission or a robots.txt change. |
| `gsb_os` | this site | Events created in GSB OS (all existing events). |

Rules the importer follows:

- **Polite:** identifies as `GSB-OS-student-project`, reads each robots.txt
  first and refuses disallowed URLs, one request at a time per site at least
  the Crawl-delay apart (events.stanford.edu 1 s, gsb.stanford.edu 10 s),
  up to 3 attempts on errors (5 s, then 15 s, or the server's Retry-After),
  never logged in (no cookies or credentials). A run takes about 1.5 minutes,
  mostly the GSB website's 10 s delay.
- **Stores only** title, start and end (Pacific; all-day events run midnight
  to midnight and show as "All day"), location name, a plain-text excerpt of
  at most 400 characters (HTML stripped, phone numbers and email addresses
  removed) and the link. No images, no full descriptions.
- **Links** are only https pages on the source's own site (issue #57):
  events.stanford.edu for `stanford_events`, www.gsb.stanford.edu or
  gsb.stanford.edu for `gsb_site`, matched exactly so look-alike hosts fail.
  A Localist event with any other link is skipped. A GSB website row with any
  other link is kept and links to the GSB events listing. Both are counted in
  the run summary. Migration 003 makes the database refuse any link that
  isn't https.
- **Categories** come from the rules in `lib/events/import/categories.js`
  (tests in `tests/events/import-categories.test.js`): athletics → sports,
  performances → social, recruiting / careers / entrepreneurship → career,
  lectures / conferences / deadlines → academic, anything unclear → academic.
- **Upsert** by `(source, external_id)`. An imported event that is no longer
  listed by its source is removed (only events starting today or later; past
  ones stay). A source that fails is left exactly as it was, and never stops
  the others. Each run logs counts per source.
- **In the pages:** imported events have no sign-up, capacity or waitlist.
  Cards and event pages show a source label, and the event page links to
  "Details and registration on <source>". They can't be edited or cancelled in
  GSB OS (refused on the server too); admins can still remove them, but one
  that's still listed comes back with the next import. `/events` and the
  calendar have an **All / Group events / Stanford calendars** filter
  (`?from=groups`, `?from=stanford`).
- `npm run db:seed` now replaces GSB OS events only and leaves imported ones.

First run against Alejandro's dev database (Nov 12, 2026, 7:30 pm Pacific):
stanford_events 5 imported (5 GSB events of 883 in the next 30 days),
gsb_site 8 imported (1 skipped as a duplicate of stanford_events),
stanford_live skipped (robots.txt).

Code: `lib/events/import/` (`run.ts` runner, `stanford-events.js`,
`gsb-site.js`, `stanford-live.js`, `http.js` polite client, `robots.js`,
`categories.js`, `text.js`, `store.ts`), `lib/events/sources.js` (labels,
filter), `db/migrations/events/002_event_sources.sql` and
`003_external_url_https.sql`, tests in
`tests/events/import-*.test.js` with saved responses in
`tests/events/fixtures/import/` (no network in tests).

**For other modules to call** (all take the database first; import from
`lib/events/`):

| Function | For | What it does |
|---|---|---|
| `getUpcomingEvents(db, { now })` in `queries.ts` | Home dashboard | Today's events plus the next 7 days (Pacific), scheduled only, soonest first |
| `removeEvent(db, viewer, eventId)` in `mutations.ts` | Admin page | Admins only: deletes the event and its sign-ups |
| `releaseAccountSignups(tx, userId, { now })` in `mutations.ts` | Account deletion | Call **inside the transaction that deletes the user, before the delete**: removes their sign-ups and promotes waitlisted students into freed spots. Without it the cascade still deletes the sign-ups but leaves the spots empty. Their organized events stay, with `created_by` set to null. |
| `seedEvents(db, { now })` in `seed.ts` | Shared seed script | The five events from [`events-seed.md`](events-seed.md), dated from today |

### How to run it

```bash
npm install
npm run db:migrate   # users/groups stand-ins, then db/migrations/events/
npm run db:seed      # migrates, then test users, groups and the 5 seed events
npm run dev          # http://localhost:3000/events
npm test             # every test in tests/ (node --test, PGlite in memory)
```

- With no `DATABASE_URL`, the database is PGlite in `.data/` (gitignored).
  To use your own Neon dev database, put `DATABASE_URL` in `.env.local`.
- PGlite allows one process at a time: stop `npm run dev` before
  `db:migrate` or `db:seed` (the scripts tell you if you forget).
- Seed dates are relative to today; run `npm run db:seed` again to move them
  back into this week. It replaces all events and sign-ups.
- Pick a test user (student, group leader, admin) from the menu at the right
  of the header. It only exists in development.
- The concurrency test (two students racing for the last spot) runs only
  when `DATABASE_URL` is set, in a throwaway schema it drops afterwards; it
  is skipped otherwise because PGlite has a single connection.
- New clone: `npm run hooks:install` sets up the gitleaks hooks.
- `npm run events:import` runs the daily import once, into `DATABASE_URL` or
  the local PGlite (stop `npm run dev` first when using PGlite). Run
  `npm run db:migrate` first so migration 002 has applied.
- On Vercel, `vercel.json` runs `GET /api/cron/import-events` daily at 13:00
  UTC (6:00 am Pacific in summer, 5:00 am in winter). The route needs
  `CRON_SECRET` in the project's environment variables (placeholder in
  `.env.example`); Vercel Cron sends it as a bearer token, and any other
  caller gets 401. The route allows 300 s (`maxDuration`).

### Stand-ins to replace when the foundation lands

Every stand-in starts with `TEMPORARY: replace when the foundation lands`.
Events code reaches them only through `lib/events/foundation.ts`, so the
switch is mostly re-pointing that one file.

| Stand-in | What it does now | Replaced by |
|---|---|---|
| `lib/dev-stubs/db.ts` | `getDb()`: PGlite in `.data/` without `DATABASE_URL`, a `pg` Pool with it; transactions | The foundation's `lib/db` |
| `lib/dev-stubs/current-user.ts` | `currentUser()` from the test user cookie; always null in production | `currentUser()` from `lib/auth` |
| `lib/dev-stubs/switch-test-user.ts` | Server action that sets the test user cookie (refuses in production) | Real sign-in |
| `lib/dev-stubs/TestUserMenu.tsx` | "Pick a test user" account menu in the header (development only) | The real account menu |
| `lib/dev-stubs/seed-data.ts` | 3 switcher users, 4 extra students for seed sign-ups, 3 groups | The foundation seed's users and groups |
| `lib/dev-stubs/seed.ts` | Seeds those users and groups; `seedUserIds()` / `seedGroupIds()` for the events seed | The shared seed script |
| `lib/dev-stubs/directory.ts` | `listGroups()`, `getGroup()`, `getUserNames()` on the stub tables | The foundation's user and group helpers (or queries on its tables) |
| `lib/dev-stubs/schema.sql` | Stub `users` (email, name, role) and `groups` (name, slug) tables | The foundation's migrations |
| `lib/dev-stubs/migrate.ts` | Migration runner with a `schema_migrations` table | The foundation's migration tool |
| `lib/dev-stubs/SiteHeader.tsx`, `NavLinks.tsx`, `nav.ts`, `CloseHeaderMenus.tsx` | The `gso-` SiteHeader, nav with the current section, phone menu, menu closing | The shared layout's header |
| `lib/dev-stubs/SiteFooter.tsx` | The fixed disclaimer (no Feedback or Privacy links yet) | The shared footer |
| `lib/dev-stubs/ComingSoon.tsx` | "Coming soon" page for the other modules | Each owner's own pages |
| `app/layout.tsx`, `app/globals.css` | Root layout, fonts, global stylesheet (the `.app-*` Events rules move to an Events stylesheet) | The foundation's root layout and stylesheet |
| `app/page.tsx`, `app/announcements/`, `app/academics/`, `app/marketplace/`, `app/rideshare/` | "Coming soon" pages | Home and each module's real pages |
| `scripts/db-migrate.ts`, `scripts/db-seed.ts` | `npm run db:migrate` / `db:seed` | The foundation's scripts |

**Before the first Events PR merges:** `db/migrations/events/001_create_events.sql`
(and, for the import, `002_event_sources.sql`) is a shared-schema change. Post it in the group chat and get Yerbatyr's
review first. It references `users(id)` and `groups(id)`, so it must run after
the foundation's tables exist.

**Design-system follow-up for the group:** `design-system/voice-and-writing.md`
still gives "Only the organizer sees who's going." as an example, but admins
can see attendee lists too. The Events pages say "Only the organizer and
admins see who's going."
