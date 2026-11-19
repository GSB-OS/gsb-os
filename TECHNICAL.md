# Technical overview

How GSB OS is put together, what exists today and what is still planned.
Updated for Checkpoint 2 (Nov 17, 2026). The live site is
https://gsb-os-one.vercel.app.

## Main pieces

**The website.** A Next.js app serves every page. Students sign in with a
Stanford email, then reach the home dashboard and the five modules. Each module
owns its pages under its own folder (for example `app/academics`) and its logic
under `lib/<module>`. _Status: live on Vercel._ Every page except sign-in and
sign-up needs a session (`proxy.ts`), and each page also checks the user itself.

**The server and database.** Pages read and write through server code
(Next.js server components and server actions), which talks to a Postgres
database through `lib/db` (`pg` on Neon, PGlite locally and in tests). Each
module's tables live in its own folder under `db/migrations/`, applied in order
by `npm run db:migrate`, which Vercel also runs before every build.
_Status: built for every module._

**Module logic.** Rules that do not need a database, such as Rideshare seat
limits, Events waitlist ordering and Academics catalog filters, are plain
functions with unit tests. _Status: built for every module._

**The Academics prototype.** `prototype/` is the separate Next.js app that
showed Academics before the shared app existed. Every page has since moved into
the shared app. The prototype stays for reference, refuses to serve in
production and listens on 127.0.0.1 only.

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
- `scripts/academics/evals/` checks the AI outputs: schema, agreement with the
  Registrar, copying, a golden set and an LLM judge.
- `npm run academics:load` loads the committed course data into Postgres.
- `docs/modules/academics-data-runbook.md` explains how to refresh everything
  each term, including the browser collectors for the data behind login.

**The design system.** `design-system/` holds the color, type and spacing
tokens, the shared component styles, the logos and the writing guide that every
module follows.

## Tools and services

| Tool or service | What we use it for |
|---|---|
| Next.js (App Router) and React | The website: pages, layouts and server code |
| Vercel | Hosting at https://gsb-os-one.vercel.app. Preview deployments work only for commits by the project owner for now |
| Neon (Postgres) | The database, with separate dev, preview and production projects |
| Login copied from Assignment 10 | Email and password sign-in limited to Stanford addresses, password screening with zxcvbn and Pwned Passwords |
| Vercel Blob | Images such as listing photos and event banners, so the database stores only their URLs |
| Claude, through Claude Code | Summarizing evaluation comments and syllabi. It runs in Claude Code's command-line mode (`claude -p`), signed in with the module owner's Claude account |
| Python | The Academics data scripts |
| `node --test`, Playwright with axe-core | Unit tests, and end-to-end tests that check every page for WCAG 2.2 AA |
| GitHub | Code, pull requests with one review each, and issues |
| gitleaks | Pre-commit and pre-push checks that stop secrets and Stanford-internal files from being committed, installed by `npm install` |
| GitHub Actions | gitleaks over the full history and `npm audit` on every pull request |

## Stored information

**Users.** Name, Stanford email, a hashed password and a role (`student`,
`group_leader` or `admin`). Email and name are encrypted with the student's
own key (AES-256-GCM); sign-in finds the account by a keyed hash of the
email. See [`docs/encryption-and-neon.md`](docs/encryption-and-neon.md).

**Module data**, as proposed in each plan:
- Academics stores courses, professors, sections, course-level evaluation
  averages, AI summaries and syllabus facts, plus student reviews (a 1 to 5
  rating and text, one per student per course) and bidding tips. Reviews and
  tips are shown without the author's name.
- Events stores events, sign-ups with the waitlist order, imported Stanford
  events, and which leaders lead which groups.
- Marketplace stores listings and their photo URLs. Photos are kept in memory
  until the Vercel Blob store is set up.
- Announcements stores followers and posts.
- Rideshare stores trips, members and their join and leave history.
  Destinations, notes, fares and flights are encrypted under keys derived
  from `RIDESHARE_ENCRYPTION_KEY`, a second key next to the shared one.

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
- Only Stanford email addresses can sign up, and only someone who can read
  that inbox can finish (#42). A new account can't sign in until the student
  opens a single-use link we email them, valid for 30 minutes, and enters
  their password. Only a SHA-256 of the link's token is stored. Sign-up gives
  the same answer whether or not the address already has an account, and
  emails an existing account's owner a sign-in note instead (#50).
- Course evaluations, comments and syllabi come from Stanford systems that
  require a login. They're shown only to signed-in students.
- Deleting an account (`/account/delete`) deletes that student's reviews,
  tips, listings, sign-ups and follows in one step.
- Every response carries security headers and a nonce-based content security
  policy.

## Open questions

- **Email ownership.** Fixed with an emailed link (#42), sent through Resend.
  Stanford single sign-on would also remove stored passwords, and stays an
  option for v2.
- **Login-only data.** Raw exports from MyGSB and Carta stay local, and the
  repo holds only aggregates and AI summaries. If several people need the raw
  files, a private store such as Vercel Blob could hold them.
- **Evaluation data rule.** We need the team to confirm that course-level
  evaluation averages and lottery history fit our rule against storing grades
  and bids.
- **Refreshing data.** The runbook covers it, but data behind Stanford login
  still has to be collected by hand each quarter by whoever owns Academics.
- **CI.** GitHub Actions scans for secrets and runs `npm audit`. Running the
  tests and the build in CI is still to do.
