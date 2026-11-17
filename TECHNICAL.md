# Technical overview

How GSB OS is put together, what exists today and what is still planned.

> Items marked _(planned)_ depend on the foundation choices Yerbatyr is making
> (issue #12).

## Main pieces

**The website.** A Next.js app serves every page. Students sign in with a
Stanford email, then reach the home dashboard and the five modules. Each module
owns its pages under its own folder (for example `app/academics`) and its logic
under `lib/<module>`. _Status: planned._ The shared app is not on `main` yet.

**The server and database.** Pages read and write through server code
(Next.js server components and server actions), which talks to a Postgres
database. Each module's tables are written down in its plan in `docs/modules/`
and go into a shared migrations folder after the team reviews them.
_Status: planned._

**Module logic.** Rules that do not need a database, such as Rideshare seat
limits, Events waitlist ordering and Academics catalog filters, are plain
functions with unit tests. _Status: built for Events, Rideshare and Academics._

**The Academics prototype.** `prototype/` is a separate Next.js app that shows
the Academics module on real data, so we can demo it before the shared app
exists. Its pages are generated at build time from JSON files. _Status:
working locally (PR #9)._

**Academics data scripts.** Python scripts in `scripts/academics/` collect
course data and turn it into the JSON the app reads.
- `fetch_public_data.py` pulls every GSB course, section, schedule and
  instructor from Stanford's public ExploreCourses API.
- Evaluations, comments, lottery history and across-the-street data come from
  MyGSB and Carta, which need a Stanford login. They were collected once with
  the owner's login and saved as CSV files in `data/academics/`.
- `build_app_data.py` joins all of it into one file per course.
- `summarize_comments.py` asks Claude to summarize each course's evaluation
  comments into themes, pros and cons, workload and properties such as cold
  calling or a final exam.
- `summarize_syllabi.py` asks Claude to extract grading weights, exams,
  assignments, policies (AI tools, cold calling, attendance, laptops), reading
  load and the session schedule from each course's syllabus.
- `claude_cli.py` is the shared helper both summarizers use to call Claude.

**The design system.** `design-system/` holds the color, type and spacing
tokens, the shared component styles, the logos and the writing guide that every
module follows.

## Tools and services

| Tool or service | What we use it for |
|---|---|
| Next.js (App Router) and React | The website: pages, layouts and server code |
| Vercel | Hosting, with a preview deployment for every pull request _(planned)_ |
| Neon (Postgres) | The database, with separate dev, preview and production projects |
| Login copied from Assignment 10 | Email and password sign-in limited to Stanford addresses, password screening with zxcvbn and Pwned Passwords |
| Vercel Blob | Images such as listing photos and event banners, so the database stores only their URLs |
| Claude, through Claude Code | Summarizing evaluation comments and syllabi. It runs in Claude Code's command-line mode (`claude -p`), signed in with the module owner's Claude account |
| Python | The Academics data scripts |
| `node --test`, ESLint | Unit tests and linting |
| GitHub | Code, pull requests with one review each, and issues |
| gitleaks | Pre-commit and pre-push checks that stop secrets from being committed |

## Stored information

**Users.** Name, Stanford email, a hashed password and a role (`student`,
`group_leader` or `admin`). Email and name are encrypted with the student's
own key (AES-256-GCM); sign-in finds the account by a keyed hash of the
email. See [`docs/encryption-and-neon.md`](docs/encryption-and-neon.md).

**Module data**, as proposed in each plan:
- Academics stores courses, professors, which professor teaches which course,
  student reviews (a 1 to 5 rating and text) and bidding tips.
- Events stores events and sign-ups, including the waitlist order.
- Rideshare stores trips and trip members.
- Marketplace stores listings, with photos in Vercel Blob. _(planned)_
- Announcements stores groups, followers and posts. _(planned)_

**Reference data.** Only public data and what the site needs are in git.
`data/academics/` holds the public ExploreCourses catalog, and the app data
holds course-level aggregates and AI summaries. Everything that came from a
Stanford login (MyGSB evaluations and comments, lottery history, the ATS
guide, Carta ratings and reviews, syllabus text) stays on the module owner's
machine. `.gitignore` files in `data/academics/` and `docs/sources/` keep it
out of git, so the repo doesn't redistribute it.

**What we never store.** Grades, GPA, transcripts, any student's bids,
financial data, phone numbers and home addresses. Students contact each other
by Stanford email.

## Secrets and user information

- Connection strings, API keys and encryption keys live in `.env.local` on each
  machine and in Vercel's environment settings. `.gitignore` excludes every
  `.env` file, and gitleaks blocks commits that contain a secret.
- The comment and syllabus summaries run through Claude Code signed in with
  the module owner's Claude account, so the project holds no Anthropic API key.
  The scripts also remove any API key from the environment before calling
  Claude.
- Passwords are hashed (argon2id). Each student's email and name are
  encrypted with their own data key, which is itself encrypted with a
  per-environment master key. Database connections must use TLS.
- Only Stanford email addresses can sign up.
- Course evaluations, comments and syllabi come from Stanford systems that
  require a login. They will only be shown to signed-in students, so the Academics
  prototype runs locally and is not deployed publicly.
- Deleting an account deletes that student's reviews, listings, sign-ups and
  rides.

## Open questions

- **Foundation choices.** We still need to settle the database library and
  migration tool, the type of `users.id`, the helper for the current user and
  their role, and the test runner. Our next step is for Yerbatyr to post these
  in the group chat so each module can write its migration.
- **Login-only data.** Raw exports from MyGSB and Carta stay local, and the
  repo holds only aggregates and AI summaries. If several people need the raw
  files, a private store such as Vercel Blob could hold them.
- **Evaluation data rule.** We need the team to confirm that course-level
  evaluation averages and lottery history fit our rule against storing grades
  and bids.
- **Refreshing data.** The public catalog refreshes with one script. Data
  behind Stanford login has to be refreshed by hand each quarter, and we have
  not decided who does it.
- **CI.** We plan a GitHub Actions workflow that runs lint, tests and the build
  on every pull request, but it is not set up yet.
