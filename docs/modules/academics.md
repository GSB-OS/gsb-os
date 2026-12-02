# Academics module: plan

**Owner:** Bruno · **Branch:** `feature/academics` (later pieces get their own
branches, e.g. `feature/academics-professors`) · **Reviewer:** TBD (see open
items in [`../project-brief.md`](../project-brief.md))

Course catalog with student reviews and 1–5 ratings, professor pages and
bidding tips. Replaces the shared Google Docs of course reviews and bidding
advice.

## Scope

| v1 (this module) | Not in v1 |
|---|---|
| Course catalog with search and filters | Grades, GPA, transcripts |
| Course page: description, professors, average rating, reviews | Personal bid points or bid results |
| One review per student per course (rating 1–5 + text); edit or delete your own | Comments or likes on reviews |
| Professor pages: courses taught, ratings across their courses | Saved searches (stretch, v2) |
| Bidding tips per course (free-text advice) | Official enrollment data |
| Course planner, added at the owner's request ([spec](academics-planner.md), confirm at standup) | |
| Admin can remove any review or tip | |

## Week 8 target

Live on the preview/production site, signed in with a Stanford account:

1. Browse `/academics`: list of seeded courses, search by code or title.
2. Open a course page and see its reviews and average rating.
3. Post a review (rating + text); the average and count update.

Everything else (professor pages, filters, bidding tips, edit/delete) comes
after Week 8.

## Data model

The tables are in the shared migration
[`db/migrations/academics/001_academics.sql`](../../db/migrations/academics/001_academics.sql).
Every name starts with `academics_`. The module owner announces the migration
in the group chat, and Yerbatyr reviews it before it's merged.

### Reference tables

`npm run academics:load` fills these from files that are in git only, the
five public CSVs in [`data/academics/`](../../data/academics/)
and the JSON that `scripts/academics/build_app_data.py` writes to
`prototype/data/academics/`. They hold public course information and
course-level aggregates of the official evaluations, with no comment text and
no per-respondent answers.

| Table | What it holds |
|---|---|
| `academics_courses` | Every GSB course in the public catalog plus the few MyGSB-only ones: code, slug, title, description, units, grading basis, `career_level` (mba, phd, undergrad), terms offered, and for the 296 courses the catalog lists (`in_catalog`) the category, requirement group, core level, 2026-27 quarters and instructors and the three evaluation averages. `active` is false once a course leaves the sources but still has reviews or tips. |
| `academics_professors` | Teaching instructors, with name and slug only |
| `academics_course_professors` | Who teaches which course in which term |
| `academics_sections` | 2026-27 sections with their official attributes (exams, projects, format, grading breakdown, open to, enrollment snapshot) |
| `academics_course_properties` | The course-level properties derived from those sections |
| `academics_evaluations` | Official averages and score distributions per course, instructor and term, with the comment count |
| `academics_comment_stats` | Per course, the comment count and how many commenters gave each background and career answer |
| `academics_comment_signals` | How many comments mention each topic (cold calling, group projects and so on) |
| `academics_comment_insights` | Claude's paraphrased summary of the comments (jsonb) |
| `academics_syllabus_facts` | Facts Claude extracted from the latest syllabus (jsonb), with `ai_policy` and `cold_calling` as generated columns for filters |
| `academics_elective_rounds` | The 2025-26 lottery round each filled section closed in. These are section results. Nobody's own bids are stored. |
| `academics_section_history` | Past and current sections with their section rating |
| `academics_gsbgen390_sponsors` | GSBGEN 390 sponsors per quarter |
| `academics_data_loads` | One row per table per load: when, from which committed files, how many rows |

### Student-owned tables

Students write these in the app. The loader never touches them.

```sql
academics_course_reviews (
  id            integer generated always as identity primary key,
  course_id     integer not null references academics_courses on delete restrict,
  user_id       integer not null references users on delete cascade,
  professor_id  integer references academics_professors on delete set null,   -- optional: who taught it
  rating        smallint not null check (rating between 1 and 5),
  body          text not null check (char_length(btrim(body)) between 20 and 2000),
  term_taken    text check (char_length(term_taken) <= 40),                     -- 'Autumn 2026'
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (course_id, user_id)                                                    -- one review per student per course
)

academics_bidding_tips (
  id          integer generated always as identity primary key,
  course_id   integer not null references academics_courses on delete restrict,
  user_id     integer not null references users on delete cascade,
  body        text not null check (char_length(btrim(body)) between 10 and 500),
  created_at  timestamptz not null default now()
)
```

Reviews and tips point at courses by id, so reloads keep those ids. The loader
updates courses in place by code. A course that drops out of the sources is
deleted only when nobody reviewed it or left a tip. Otherwise it's marked
inactive and hidden from the catalog, and it comes back under the same id if a
later load lists it again. The database backs this up: `on delete restrict`
refuses to delete a course that has reviews or tips.

Average rating and review count will be computed with a query (`avg(rating)`,
`count(*)` grouped by course) and never stored, so they can't drift.

Deleting an account deletes the student's reviews and tips. Both tables cascade
from `users`, and `deleteAcademicsDataForUser(tx, userId)` in
[`lib/academics/account.ts`](../../lib/academics/account.ts) does it
explicitly. `deleteAccount()` in `lib/auth/delete-account.ts` (#90) calls it
inside the transaction that deletes the user, next to the other modules'
deletion steps.

The data rules apply here as well.
- No grades, transcript data, personal bid points or bid results. Tips are
  general advice ("clears in round 1, bid early"). The form will say so.
- Professors are a name and the courses they teach. Nothing else about them.
- Reviews are shown without the author's name (see decisions below), and
  `user_id` is stored to enforce one review per student and to let authors edit.
- `tests/academics/db.test.ts` fails if any Academics table gains a
  sensitive column or a reference table gains a comment-text column.

### Loading the course data

```bash
npm run db:migrate        # creates the tables
npm run academics:load    # fills the reference tables (also runs pending migrations)
```

`npm run academics:load` is a separate step from `npm run db:seed`, which only
seeds test users, groups and events. Run it once on every new dev database
and again after the JSON or CSVs change. Preview and production deploys run it
automatically as part of `npm run vercel-build`. It runs in one transaction,
so a failed load leaves the old data in place, and running it twice gives the
same result. It prints the row count of each table. It uses `DATABASE_URL`
from `.env.local` when it's set, otherwise the local PGlite database in `.data/`.

Until it has run, the catalog and course pages say the course data isn't
loaded and show the command.

## In the shared app now

Every Academics page runs in the shared app, behind the Stanford login: the
catalog (`/academics`), course pages (`/academics/courses/[slug]`), the course
planner (`/academics/planner`), GSBGEN 390 (`/academics/gsbgen-390`), across
the street (`/academics/across-the-street` and its course pages), the academic
calendar (`/academics/calendar`) and professors (`/academics/professors` and
each professor's page). Each page calls `requireUser()` and renders per
request. Code lives in `app/academics/`, `components/academics/` and
`lib/academics/`. Shared styles are in `app/academics/academics.css`, scoped
under `.acad` so they can't affect other modules, and page-specific styles stay
in CSS modules next to each page.

The catalog and course pages read Postgres through `getCourses()` and
`getCourse()` in `lib/academics/data.ts`, which return exactly the shapes the
committed JSON had. The planner still reads `prototype/data/academics/planner.json`.
GSBGEN 390, across the street, the calendar and professors read the committed
JSON in `prototype/data/academics/` (aggregates only, no comment or review
text) through the loaders in `lib/academics/static-data.ts`. The prototype
keeps its own copies only so it still runs on a laptop.

Course pages carry an "About these summaries" note next to the AI summary,
linked from under the At a glance tiles, as planned in
[`AI-CONSENT.md`](../../AI-CONSENT.md). It says Claude wrote the text from
anonymous MyGSB evaluation comments and posted syllabi, that it can be wrong,
that students should check the official evaluations and syllabus, that no
student's identity or personal data is used, and when the summaries were last
generated. Update `LAST_GENERATED` in `components/academics/AboutSummaries.tsx`
whenever the summarize scripts run again. Across-the-street pages say their
ratings come from Carta.

Reviews and tips are built. Each course page has the rating summary and a
1 to 5 star distribution, the student's own review form (post, update or
delete), everyone's reviews as "MBA student", and the bidding tips with an add
form. Authors delete their own, and admins can remove any review or tip, after
a confirmation in the page. Catalog cards show the student rating next to the
official one.

- **Logic:** `lib/academics/reviews.ts` (queries and permissions),
  `lib/academics/validation.ts` (form checks and text screening) and
  `lib/academics/actions.ts` (server actions).
- **UI:** `components/academics/CourseReviews.tsx`, `ReviewForm.tsx` and
  `TipForm.tsx`.
- **Screening:** text with a phone number, email address, payment handle or a
  student's own results is refused, and so are bid points in tips.
- **Limits:** each student can leave 3 tips per course and 10 per day. Reviews
  are capped at one per student per course by the table.
- **Tests:** `tests/academics/reviews.test.ts` and
  `tests/e2e/academics-reviews.spec.ts`, which also runs axe.

### AI-written text is plain text (SA-40)

The comment summaries and syllabus facts come from untrusted sources, so they
are checked three times before a student sees them:

- `summarize_comments.py` and `summarize_syllabi.py` refuse any output with a
  URL, Markdown image or link, HTML, CSS `url()`, email or phone number
  (`scripts/academics/output_safety.py`). The course is skipped and not saved.
- `npm run academics:load` checks each row's shape and text with
  `cleanInsights()` and `cleanSyllabus()` (`lib/academics/ai-text.ts`) and
  leaves out a flagged row, printing why.
- `selectCourse()` cleans both again on every read.

Render AI text only as React text. Never pass it to `dangerouslySetInnerHTML`
or a Markdown renderer, and never build an `href`, `src` or `style` from it.
`tests/academics/ai-text.test.ts` checks this for the Academics files.
`evals/injection_check.py --attack exfil --syllabi 3` tests the model live.

## Pages and routes

| Route | What it shows | Phase |
|---|---|---|
| `/academics` | Catalog: search box, course cards (code, title, avg rating, # reviews) | 1 |
| `/academics/courses/[slug]` | Course details, professors, rating summary, reviews, your review form | 1 |
| `/academics/courses/[slug]` (tips section) | Bidding tips list + add tip | 2 |
| `/academics/professors` | Professor directory: search by name, course code or title, filter by 2026-27 quarter, sort by name or teaching score | 2 (built) |
| `/academics/professors/[slug]` | Professor's courses and average rating across their reviews | 2 (built) |
| `/academics` (filters) | Filter by area, core/elective, minimum rating; sort by rating or # reviews | 2 |
| `/academics/gsbgen-390` | Independent study guide: key facts, 2026-27 deadlines (the next one marked), steps to apply, student tips and a searchable sponsor list by quarter, see below | 2 (built) |
| `/academics/calendar` | Academic calendar 2026-27: coming up, quarter timelines, dates by category, .ics download | Built |
| `/academics/across-the-street` | Across-the-street (ATS) catalog: the 450 non-GSB courses GSB students took in 2024-25, with Carta rating, hours, filters and sort | Built |
| `/academics/across-the-street/[slug]` | ATS course page: Carta rating by term, professors by term, hours, and a link to the written reviews on Carta | Built |

### GSBGEN 390 page

`app/academics/gsbgen-390/` paraphrases
[`academics-gsbgen-390.md`](academics-gsbgen-390.md). The rules and dates live
in that doc and in `lib/academics/gsbgen390.ts`, so update both when
MyGSB publishes next year's deadlines. The sponsor list comes from
`data/academics/gsbgen390-sponsors.csv` through
`scripts/academics/build_gsbgen390.py` (part of `npm run data`). Each sponsor name
links to that professor's page. The few sponsors with no professor page (they
don't appear in the course listings or evaluations the pages are built from)
stay plain text. The official rules line links to MyGSB through `MYGSB_URL` in
the page.

### Academic calendar (`/academics/calendar`)

The 2026-27 dates from MyGSB's academic calendar (`data/academics/academic-calendar-2026-27.csv`),
in their own section of the site. `scripts/academics/build_calendar_data.py` turns the CSV into
`prototype/data/academics/calendar.json` and runs as part of `npm run data`.
"Coming up" reads today's date in the browser after hydration, so the server render never depends on
the current date. Each quarter gets a week-by-week timeline (class days, breaks, exams, deadlines) and
its list of dates, with category toggles and a quarter selector. "Add to calendar" builds an .ics file
of the dates shown, in the browser, as all-day events with a stable UID per row. A quarter's class span
runs from its earliest "first day" or "classes begin" row to its last "last day" row, so Spring starts
on Mon, Mar 29 (University classes) even though MBA classes begin Thu, Apr 1. The page tells students
the dates can change and that course deadlines vary, and points them to MyGSB.

## Professor pages

There is a professor directory at `/academics/professors` and a page
for each of 314 professors at `/academics/professors/[slug]`. That covers the
279 people teaching in 2026-27 and 35 more who appear only in the 2024-26
evaluations. Each page lists the courses they teach in 2026-27 by quarter,
their official Content, Teaching and Learning averages with a per-course,
per-term table, the quarters they sponsor GSBGEN 390, and their evaluation and
comment counts. Professor names on course pages link to these pages. The
directory's teaching sort uses the same Bayesian average as the catalog, so one
small course can't top the list.

The data comes from `scripts/academics/build_professors.py`, which runs after
`build_app_data.py` in `npm run data`. Evaluations list professors as "J
Kepler", so the script matches each name to a full name by first initial and
surname. 188 of the 215 evaluation names match. The other 27 keep the name as
written, and their pages say so. Student reviews of professors wait for the
shared sign-in and users table (issue #12), so the page shows an empty state
for now.

## Code layout (fits the Next.js App Router; adjust to the foundation's conventions)

```
app/academics/page.tsx                    catalog
app/academics/courses/[slug]/page.tsx     course page
app/academics/professors/[slug]/page.tsx  professor page
lib/academics/queries.ts                  read queries (catalog, course, ratings)
lib/academics/actions.ts                  server actions: upsert/delete review, add/delete tip
lib/academics/validation.ts               input validation (rating 1–5, text length, etc.)
components/academics/*                    CourseCard, RatingStars, ReviewForm, ReviewList, ...
tests/academics/*                         tests for validation and server logic
```

Everything the module owns lives under these paths. Shared files
(`lib/types.ts`, migrations, seed script) are touched only via announced,
reviewed changes.

## Server rules (and what the tests check)

- Only signed-in users can post; anyone signed in can read.
- Rating must be an integer 1–5; review text 20–2000 characters; tip text
  10–500 characters.
- A second review from the same student on the same course updates the first
  rather than creating a duplicate.
- Students can edit or delete only their own reviews and tips; admins can
  delete any.
- Deleting a user removes their reviews and tips (cascade).
- Empty states: no courses match the search, course has no reviews yet, no tips
  yet.
- Errors show a friendly message, never a stack trace.

## Seed data

`npm run db:seed` (foundation) seeds test users, groups and events, and no
courses. The course catalog comes from `npm run academics:load` (see "Loading
the course data" above), from the public GSB course listings and the committed
course-level JSON. A few sample reviews for demos can come later, once the
review form exists.

The real course data (catalog, evaluations, syllabi, Carta) lives in
[`data/academics/`](../../data/academics/). How it was collected and how to
refresh it each quarter and year is in the
[Academics data runbook](academics-data-runbook.md).

## Phases

| Phase | Work | Depends on |
|---|---|---|
| **0: now** (foundation not up yet) | Post schema in chat; prepare course/professor seed data; build validation logic and tests; build UI components against mock data | Nothing |
| **1: Week 8 target** | Migration for `courses`, `professors`, `course_professors`, `course_reviews`; catalog + search; course page; post review; works on preview | Foundation: Next.js app, auth, DB, seed script |
| **2** | Professor pages, filters and sort, edit/delete own review, bidding tips, rating distribution | Phase 1 merged |
| **3: polish** | Empty states, error messages, mobile layout, admin delete hook for Yerbatyr's admin page, account-deletion test, screenshots | Admin page |

Each phase is one or more small PRs, each with a screenshot and one approval.

## Across-the-street courses

`scripts/academics/build_ats_data.py` turns the three ATS CSVs in
`data/academics/` into `prototype/data/academics/ats-courses.json` (index) and
`prototype/data/academics/ats/<slug>.json` (one file per course). It runs as
part of `npm run data`.

- The script never reads Carta's written reviews, and the committed JSON holds
  course-level aggregates only. Course pages show an empty state with a link to
  Carta where the reviews would go. GSB OS doesn't copy Carta's written
  reviews.
- Cross-listed courses share one Carta page. The script links them when their
  Carta summary and every term, professor and rating row match.
- Carta repeats a co-taught section's rating under each professor. Term totals
  count each section once, so rating counts are lower than Carta's own total.
- "Highest rated" uses a Bayesian average (prior 4.5, weight 20 ratings), like
  `rankScore` for GSB courses.
- The catalog notes the degree rules from
  [`academics-planner.md`](academics-planner.md) and the survival guide. Up to
  10 ATS units count, courses under 100 don't count, and a letter grade is
  recommended.
- Carta ratings are Stanford-internal. Both pages say so, and they're shown
  only behind the Stanford sign-in.

## Decisions (defaults until the owner says otherwise)

| Question | Default |
|---|---|
| Are reviews anonymous to other students? | Yes: shown as "MBA student", author stored for one-per-student and editing |
| Extra rating dimensions (workload, difficulty)? | No for v1: one overall 1–5 rating |
| Bidding tips: per course or a general page too? | Per course only in v1 |
| Show which professor and term the review is about? | Optional fields on the review form |
| Course data source | Hand-entered from the public GSB catalog, ~10–30 courses |

## Questions for the foundation owner (Yerbatyr)

- DB access library and migration tool (raw SQL with `@neondatabase/serverless`
  as in A9/A10, or an ORM)?
- Type of `users.id` (uuid vs serial) and the helper for "current user" and
  role checks in server code.
- Test runner (`npm test` → Vitest or Jest?).
- Folder conventions for module code (`app/academics`, `lib/academics`, ...).
